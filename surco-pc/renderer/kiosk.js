// Raspberry con pantalla táctil: teclado en pantalla y diseño para pantallas pequeñas.
(function () {
  const KIOSK = new URLSearchParams(location.search).get('kiosk') === '1';
  if (!KIOSK) return;
  document.documentElement.classList.add('kiosk');
  const rows = [
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
    ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
    ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'ñ'],
    ['⇧', 'z', 'x', 'c', 'v', 'b', 'n', 'm', '⌫'],
    ['✕', ' ', '✓'],
  ];
  const kb = document.createElement('div');
  kb.id = 'osk';
  kb.className = 'hidden';
  kb.innerHTML = rows.map(r => `<div class="r">${r.map(k => `<button data-k="${k}" class="${k === ' ' ? 'sp' : (k.length > 1 || '⇧⌫✕✓'.includes(k)) ? 'fn' : ''}">${k === ' ' ? 'espacio' : k}</button>`).join('')}</div>`).join('');
  document.body.appendChild(kb);
  let target = null, shift = false;
  const paint = () => kb.querySelectorAll('button').forEach(b => { const k = b.dataset.k; if (k.length === 1 && /[a-zñ]/.test(k)) b.textContent = shift ? k.toUpperCase() : k; });
  const show = el => { target = el; kb.classList.remove('hidden'); document.documentElement.classList.add('osk-on'); };
  const hide = () => { kb.classList.add('hidden'); document.documentElement.classList.remove('osk-on'); target = null; };
  document.addEventListener('focusin', e => { if (e.target.matches('input')) show(e.target); });
  document.addEventListener('pointerdown', e => { if (e.target.matches('input')) show(e.target); });
  setTimeout(() => { const a = document.activeElement; if (a && a.matches('input') && a.offsetParent) show(a); }, 300);
  kb.addEventListener('mousedown', e => e.preventDefault());   // que el cuadro no pierda el foco
  kb.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !target) return;
    const k = b.dataset.k;
    const ins = ch => {
      const s = target.selectionStart ?? target.value.length, en = target.selectionEnd ?? s;
      target.value = target.value.slice(0, s) + ch + target.value.slice(en);
      target.selectionStart = target.selectionEnd = s + ch.length;
      target.dispatchEvent(new Event('input', { bubbles: true }));
    };
    if (k === '⇧') { shift = !shift; paint(); return; }
    if (k === '⌫') {
      const s = target.selectionStart ?? target.value.length, en = target.selectionEnd ?? s;
      const a = s === en ? Math.max(0, s - 1) : s;
      target.value = target.value.slice(0, a) + target.value.slice(en);
      target.selectionStart = target.selectionEnd = a;
      target.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (k === '✕') { target.blur(); hide(); return; }
    if (k === '✓') {
      const t = target;
      t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      t.blur(); hide(); return;
    }
    ins(shift ? k.toUpperCase() : k);
    if (shift) { shift = false; paint(); }
  });
  document.addEventListener('click', e => { if (target && !e.target.closest('#osk') && !e.target.closest('input')) { target.blur(); hide(); } });
})();
