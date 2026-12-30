import publishedClasses from './classes.js?v=3';

const $ = (id) => document.getElementById(id);
const storageKey = 'rastgele-classes-v1';
let localClasses = [];
try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
  if (Array.isArray(saved)) localClasses = saved.filter(c => c && typeof c.id === 'string' && typeof c.name === 'string' && c.name.trim() && Array.isArray(c.students) && c.students.length > 0 && c.students.every(n => typeof n === 'string' && n.trim()));
} catch { /* Tarayıcı depolaması kapalıysa yayınlanan listelerle devam et. */ }
// Önceki sürümdeki şube yazımını, yerel listeleri silmeden düzelt.
const previousNames = { '5aa': '5/AA', '5ab': '5/AB', '6aa': '6/AA', '6ae': '6/AE', '7ad': '7/AD', '8ad': '8/AD', '8ae': '8/AE' };
localClasses = localClasses.map(c => {
  const published = publishedClasses.find(p => p.id === c.id);
  if (!published) return c;
  const updated = { ...c, name: c.name === previousNames[c.id] ? published.name : c.name };
  // Eski 34 isimlik listenin değiştirilmemiş kopyalarına kalan dört ismi ekle.
  if (c.id === '7ad' && c.students.length === 34 && c.students.every((n, i) => n === published.students[i])) updated.students = [...published.students];
  return updated;
});
const classes = publishedClasses.map(c => localClasses.find(l => l.id === c.id) || c);
classes.push(...localClasses.filter(c => !publishedClasses.some(p => p.id === c.id)));
let current = classes[0];
const rounds = new Map();
let busy = false;
let editing = false;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const state = () => {
  if (!rounds.has(current.id)) rounds.set(current.id, { selected: new Set(), excluded: new Set(), history: [] });
  return rounds.get(current.id);
};
const activeNames = () => current.students.filter(n => !state().excluded.has(n));
const candidates = () => activeNames().filter(n => !$('no-repeat').checked || !state().selected.has(n));

function renderClasses() {
  const sorted = [...classes].sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true }));
  $('class-select').replaceChildren(...sorted.map(c => new Option(`${c.name}${c.expectedCount > c.students.length ? ' (liste eksik)' : ''}`, c.id)));
  $('class-select').value = current.id;
}
function renderRoster() {
  const s = state();
  const term = $('search').value.toLocaleLowerCase('tr').trim();
  const rows = [];
  current.students.forEach((name, index) => {
    if (!name.toLocaleLowerCase('tr').includes(term)) return;
    const item = document.createElement('li');
    const label = document.createElement('label');
    label.className = `student-row${s.selected.has(name) ? ' chosen' : ''}${s.excluded.has(name) ? ' excluded' : ''}`;
    const number = document.createElement('span');
    number.className = 'student-number';
    number.textContent = String(index + 1).padStart(2, '0');
    const text = document.createElement('span');
    text.className = 'student-name';
    text.textContent = name;
    label.append(number, text);
    if (s.selected.has(name)) {
      const mark = document.createElement('span');
      mark.className = 'row-mark';
      mark.textContent = '✓';
      mark.title = 'Bu turda seçildi';
      label.append(mark);
    }
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = !s.excluded.has(name);
    checkbox.disabled = busy;
    checkbox.setAttribute('aria-label', `${name} seçime dahil`);
    checkbox.addEventListener('change', () => {
      checkbox.checked ? s.excluded.delete(name) : s.excluded.add(name);
      render();
    });
    label.append(checkbox);
    item.append(label);
    rows.push(item);
  });
  $('roster').replaceChildren(...rows);
  $('empty-search').hidden = rows.length > 0;
}
function render() {
  const s = state();
  const active = activeNames();
  const count = candidates().length;
  const selected = active.filter(n => s.selected.has(n)).length;
  $('class-badge').textContent = `${current.name} sınıfı`;
  $('pool-label').textContent = `${count} İSİM · EŞİT ŞANS`;
  const incomplete = current.expectedCount > current.students.length;
  const rosterCount = incomplete ? `${current.students.length}/${current.expectedCount}` : current.students.length;
  $('roster-count').textContent = rosterCount;
  $('list-note').hidden = !incomplete;
  $('list-note').textContent = incomplete ? `Liste eksik: ${current.expectedCount} öğrenciden ${current.students.length} isim görünüyor. Fotoğrafın altında kalan ${current.expectedCount - current.students.length} isim henüz eklenmedi; seçim görünen isimler arasından yapılır.` : '';
  $('remaining-count').textContent = `${count} kişi ${$('no-repeat').checked ? 'sırada' : 'seçimde'}`;
  $('selected-count').textContent = `${selected} seçildi`;
  $('progress-fill').style.width = `${active.length ? selected / active.length * 100 : 0}%`;
  $('footer-count').textContent = `${current.name} · ${rosterCount} öğrenci`;
  $('draw-label').textContent = !active.length ? 'Önce listeden bir isim aç' : !count ? 'Yeni turu başlat' : s.history.length ? 'Bir isim daha seç' : 'Rastgele bir isim seç';
  $('draw-button').disabled = busy || !active.length;
  ['class-select', 'no-repeat', 'reset', 'edit-class', 'add-class'].forEach(id => $(id).disabled = busy);
  renderRoster();
  const history = s.history.map((name, i) => {
    const chip = document.createElement('span');
    chip.className = 'history-chip';
    const order = document.createElement('b');
    order.textContent = String(s.history.length - i).padStart(2, '0');
    chip.append(order, document.createTextNode(name));
    return chip;
  });
  if (!history.length) {
    const empty = document.createElement('p');
    empty.className = 'history-empty';
    empty.textContent = 'İlk isim burada yerini bekliyor.';
    history.push(empty);
  }
  $('history').replaceChildren(...history);
}
function clearResult() {
  $('draw-stage').classList.remove('has-result', 'reveal');
  $('ticket').firstElementChild.textContent = '?';
  $('result-kicker').textContent = 'HERKESİN BİR ŞANSI VAR';
  $('result-name').textContent = 'Söz kimin olacak?';
  $('result-caption').textContent = 'Sınıf hazırsa, başlayalım.';
  $('announcement').textContent = '';
}
function resetRound() {
  state().selected.clear();
  state().history = [];
  clearResult();
  render();
}
async function draw() {
  if (busy || $('class-dialog').open || !activeNames().length) return;
  if (!candidates().length) resetRound();
  const pool = candidates();
  busy = true;
  $('draw-stage').classList.remove('reveal');
  $('draw-stage').classList.add('is-drawing');
  $('result-kicker').textContent = 'BİR KÜÇÜK HEYECAN…';
  render();
  $('draw-label').textContent = 'İsim seçiliyor…';
  await new Promise(resolve => setTimeout(resolve, reducedMotion.matches ? 0 : 600));
  const name = pool[Math.floor(Math.random() * pool.length)];
  const s = state();
  s.selected.add(name);
  s.history.unshift(name);
  // Çok uzun oturumlarda belleği sınırla; geçmiş alanı kendi içinde kaydırılır.
  if (s.history.length > 1000) s.history.length = 1000;
  $('ticket').firstElementChild.textContent = '✦';
  $('result-kicker').textContent = 'ŞİMDİ SÖZ SENDE';
  $('result-name').textContent = name;
  $('result-caption').textContent = !$('no-repeat').checked || candidates().length ? 'Hadi, seni dinliyoruz.' : 'Herkese sıra geldi! Yeni bir tur başlatabilirsin.';
  $('announcement').textContent = `Seçilen öğrenci: ${name}.`;
  $('draw-stage').classList.remove('is-drawing');
  $('draw-stage').classList.add('has-result', 'reveal');
  busy = false;
  render();
  $('history').scrollTop = 0;
}
$('draw-button').addEventListener('click', draw);
$('reset').addEventListener('click', resetRound);
$('no-repeat').addEventListener('change', render);
$('search').addEventListener('input', renderRoster);
$('class-select').addEventListener('change', () => {
  current = classes.find(c => c.id === $('class-select').value);
  $('search').value = '';
  clearResult();
  render();
});
document.addEventListener('keydown', event => {
  if (event.code !== 'Space' || event.repeat || event.altKey || event.ctrlKey || event.metaKey || $('class-dialog').open) return;
  if (event.target.closest('input, textarea, select, button, a, [contenteditable]')) return;
  event.preventDefault();
  draw();
});
function openEditor(isEditing) {
  editing = isEditing;
  $('dialog-title').textContent = editing ? 'Sınıfı düzenle' : 'Yeni sınıf ekle';
  $('class-name').value = editing ? current.name : '';
  $('student-names').value = editing ? current.students.join('\n') : '';
  $('form-error').textContent = '';
  $('class-dialog').showModal();
}
$('add-class').addEventListener('click', () => openEditor(false));
$('edit-class').addEventListener('click', () => openEditor(true));
$('close-dialog').addEventListener('click', () => $('class-dialog').close());
$('class-form').addEventListener('submit', event => {
  event.preventDefault();
  const name = $('class-name').value.trim();
  const students = [...new Set($('student-names').value.split(/\r?\n/).map(n => n.trim()).filter(Boolean))];
  if (!name || !students.length) { $('form-error').textContent = 'Sınıf adını ve en az bir öğrenci ismini yazın.'; return; }
  if (students.length > 500) { $('form-error').textContent = 'Bir sınıfa en fazla 500 isim ekleyebilirsiniz.'; return; }
  if (classes.some(c => (!editing || c.id !== current.id) && c.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'))) { $('form-error').textContent = 'Bu sınıf adı zaten kullanılıyor.'; return; }
  const entry = { id: editing ? current.id : `local-${Date.now()}-${Math.random().toString(36).slice(2,8)}`, name, students };
  if (editing && current.expectedCount) entry.expectedCount = current.expectedCount;
  const saved = [...localClasses.filter(c => c.id !== entry.id), entry];
  try { localStorage.setItem(storageKey, JSON.stringify(saved)); } catch { $('form-error').textContent = 'Tarayıcı listeyi kaydedemedi. Depolama iznini kontrol edip tekrar deneyin.'; return; }
  localClasses = saved;
  if (editing) classes[classes.findIndex(c => c.id === entry.id)] = entry;
  else classes.push(entry);
  current = entry;
  rounds.delete(entry.id);
  $('search').value = '';
  renderClasses();
  clearResult();
  render();
  $('class-dialog').close();
});
if (!document.documentElement.requestFullscreen) $('fullscreen').hidden = true;
$('fullscreen').addEventListener('click', async () => {
  try { document.fullscreenElement ? await document.exitFullscreen() : await document.documentElement.requestFullscreen(); } catch { /* Tam ekran tarayıcı tarafından engellenirse sayfa kullanılabilir kalır. */ }
});
document.addEventListener('fullscreenchange', () => {
  const active = !!document.fullscreenElement;
  $('fullscreen').setAttribute('aria-label', active ? 'Tam ekrandan çık' : 'Tam ekranı aç');
  document.querySelector('.fullscreen-label').textContent = active ? 'Tam ekrandan çık' : 'Tam ekran';
});
renderClasses();
render();
