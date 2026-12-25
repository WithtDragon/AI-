'use strict';
// Use the existing local service and the same photo pipeline as manual imports.
(() => {
  function confirmSide(src) {
    const dialog = $('whichSide');
    $('sidePreview').src = src;
    dialog.returnValue = 'cancel';
    return new Promise(resolve => {
      dialog.onclose = () => {
        $('sidePreview').removeAttribute('src');
        resolve(dialog.returnValue);
      };
      $('sideLeft').onclick = () => dialog.close('left');
      $('sideRight').onclick = () => dialog.close('right');
      $('sideSkip').onclick = () => dialog.close('skip');
      dialog.showModal();
    });
  }

  $('fromA').onclick = () => {
    if (Object.keys(photos).length) {
      warn('请先清空当前照片，以免把两件产品混在一起。');
      return;
    }
    $('captureZip').click();
  };
  $('captureZip').onchange = async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file || busy || $('fromA').disabled || Object.keys(photos).length) return;
    busy = true;
    warn();
    refresh();
    try {
      if (file.size > 48 * 1024 * 1024) throw Error('请使用不超过 48 MiB 的 ZIP，或解压后逐张添加。');
      const response = await fetch('capture', {
        method: 'POST', headers: {'Content-Type': 'application/zip'}, body: file
      });
      const pkg = await response.json();
      if (!response.ok) throw Error(pkg.error || '请重新从拍摄助手导出 ZIP。');
      const side = pkg.photos.side;
      const dir = side && !pkg.direction ? await confirmSide(side) : pkg.direction;
      if (side && !['left', 'right', 'skip'].includes(dir)) return;
      const incoming = {front: pkg.photos.front, back: pkg.photos.back};
      if (dir === 'left' || dir === 'right') incoming[dir] = side;
      for (const [view, uri] of Object.entries(incoming)) {
        if (!uri) continue;
        const [head, base64] = uri.split(',');
        const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
        await add(view, new File([bytes], view, {type: head.slice(5, head.indexOf(';'))}));
      }
      const skipped = pkg.skipped.map(view => view === 'top' ? '顶部' : '斜侧面');
      if (dir === 'skip') skipped.push('侧面');
      const message = [
        pkg.sample ? 'A 模块合成样例，仅供联调。' : '已导入 A 模块照片，请核对方位。',
        skipped.length ? '未使用' + skipped.join('、') + '。' : '',
        '请按物品形状选择产品类别。'
      ];
      $('captureNote').textContent = message.join('');
      $('captureNote').hidden = false;
    } catch (err) {
      for (const k of keys) remove(k);
      warn(err.message || '导入失败，请检查 ZIP。');
    } finally {
      busy = false;
      refresh();
    }
  };
})();
