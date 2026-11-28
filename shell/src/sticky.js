// Sticky note window: text and colour are saved as you type; drag the top strip to move it.
const S = window.shell; const id = new URLSearchParams(location.search).get('id') || '';
const note = document.getElementById('note'); const t = document.getElementById('t');
document.getElementById('del').textContent = '✕';
const setColor = (c) => { note.className = c; };
S.stickyGet(id).then((n) => { if (!n) return; t.value = n.text; setColor(n.color); if (!n.text) t.focus(); }).catch(() => {});
let timer = null;
t.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => S.stickySet(id, { text: t.value }), 400); });
for (const b of document.querySelectorAll('[data-c]')) b.onclick = () => { setColor(b.dataset.c); S.stickySet(id, { color: b.dataset.c }); };
document.getElementById('del').onclick = () => { if (!t.value.trim() || confirm('Delete this note?')) S.stickyDelete(id); };
