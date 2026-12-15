import type { SaveStore } from '../core/storage.ts';
import type { Visit } from '../save/visit.ts';
import { exportVisit, importVisit, maxVisitBytes } from '../save/transfer.ts';

export function mountTransfer(store:SaveStore<Visit>, visit:Visit):void {
  const section = document.createElement('section');
  section.id = 'transfer';
  section.setAttribute('aria-label','Transfer a visit');
  section.innerHTML = `
    <button class="icon-button" id="export-visit">Export visit</button>
    <button class="icon-button" id="import-visit">Import visit</button>
    <div hidden>
      <p id="transfer-hint"></p>
      <input type="file" accept=".json,application/json" aria-label="Visit file">
      <textarea spellcheck="false" aria-label="Visit JSON" rows="3" maxlength="${maxVisitBytes}"></textarea>
      <a class="icon-button" download="tuxedo-visit.json">Save file</a>
      <button class="icon-button" id="copy-visit">Copy</button>
      <button class="icon-button" id="preview-visit">Preview visit</button>
      <button class="icon-button" id="recover-visit">Previous visit</button>
      <p role="status"></p>
      <button class="primary" id="replace-visit" hidden>Replace visit and reload</button>
    </div>`;
  document.querySelector('#settings-form')!.after(section);
  const get = (id:string) => section.querySelector<HTMLButtonElement>('#'+id)!;
  const area = section.querySelector('textarea')!;
  const file = section.querySelector('input')!;
  const download = section.querySelector('a')!;
  const panel = section.querySelector('div')!;
  const hint = section.querySelector<HTMLElement>('#transfer-hint')!;
  const message = section.querySelector<HTMLElement>('[role=status]')!;
  const confirm = get('replace-visit');
  let pending:Visit | undefined, revision = 0;
  function clear():void {
    revision++;
    pending = undefined;
    confirm.hidden = true;
    message.textContent = '';
    if (download.href) URL.revokeObjectURL(download.href);
    download.removeAttribute('href');
  }
  function open(exporting:boolean):void {
    clear();
    panel.hidden = false;
    area.readOnly = exporting;
    file.hidden = get('preview-visit').hidden = get('recover-visit').hidden = exporting;
    download.hidden = get('copy-visit').hidden = !exporting;
    file.value = area.value = '';
    hint.textContent = exporting ? 'Keep this file private. It includes your name, settings and progress.'
      : 'Choose a file, paste your visit below or preview the backup from your last import.';
    if (exporting) {
      area.value = exportVisit(visit);
      download.href = URL.createObjectURL(new Blob([area.value], {type:'application/json'}));
    }
    if (exporting) area.focus();
    else file.focus();
  }
  function preview(data:string):void {
    clear();
    try {
      const incoming = importVisit(data);
      const {cash,session} = incoming.ledger;
      message.textContent = `${incoming.profile!.name} · C$${cash}${session ? ' · '+session.kind : ''}. Replace your current visit? A backup will be saved on this device.`;
      pending = incoming;
      confirm.hidden = false;
    } catch { message.textContent = 'This visit is invalid or from an unsupported version. Nothing changed.'; }
  }
  get('export-visit').disabled = !visit.profile;
  document.querySelector('#patron-form')!.addEventListener('submit',() => { get('export-visit').disabled = !visit.profile; });
  get('export-visit').onclick = () => open(true);
  get('import-visit').onclick = () => open(false);
  get('copy-visit').onclick = async () => {
    area.select();
    try { await navigator.clipboard.writeText(area.value); message.textContent = 'Visit copied.'; }
    catch { message.textContent = 'Copy the selected text with your device’s Copy command.'; }
  };
  area.oninput = () => { clear();file.value = ''; };
  get('preview-visit').onclick = () => preview(area.value);
  file.onchange = async () => {
    clear();
    const chosen = file.files?.[0], ticket = revision;
    if (!chosen) return;
    area.value = '';
    if (chosen.size > maxVisitBytes) { message.textContent = 'Choose a file under 256 KB.'; return; }
    try {
      const text = await chosen.text();
      if (ticket === revision) preview(area.value = text);
    } catch { message.textContent = 'Couldn’t open the file. Try pasting the text.'; }
  };
  get('recover-visit').onclick = async () => {
    clear();
    const ticket = revision;
    const backup = await store.load('visit:recovery',true);
    if (ticket !== revision) return;
    file.value = area.value = '';
    if (backup.profile) preview(exportVisit(backup));
    else message.textContent = 'No previous named visit on this device.';
  };
  confirm.onclick = async () => {
    if (!pending || confirm.disabled) return;
    confirm.disabled = true;
    try {
      await store.replace('visit',visit,pending);
    } catch {
      confirm.disabled = false;
      message.textContent = 'Couldn’t save the backup and visit. Check storage space and close other café tabs.';
      return;
    }
    // A diagnostic override must not mask the imported clock or quality setting.
    const url = new URL(location.href);
    url.searchParams.delete('tier');
    url.searchParams.delete('time');
    if (url.href === location.href) location.reload();
    else location.replace(url.href);
  };
  document.querySelector('#settings-dialog')!.addEventListener('close', () => {
    clear(); panel.hidden = true; file.value = area.value = '';
  });
}
