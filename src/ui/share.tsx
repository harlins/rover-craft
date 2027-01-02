import { useEffect, useRef, useState } from 'preact/hooks';
import { clearUrl, codeInUrl, decodeCraft, encodeCraft, linkFor, ShareError } from '../game/share';
import { backup, importCraft, restore } from '../game/store';
import { CHASSIS_SIZES, CHASSIS_TYPES } from '../sim/catalog';
import { missing } from '../sim/craft';
import type { Craft } from '../sim/types';
import { Dialog } from './bits';

export const craftLine = (c: Craft) => `${CHASSIS_TYPES[c.chassis.type].name} ${CHASSIS_SIZES[c.chassis.size].name.toLowerCase()}, ${c.parts.length} komponen, ${c.wires.length} kabel`;
const why = (e: unknown) => (e instanceof ShareError ? e.message : 'Ada yang salah saat membaca data ini. Coba lagi.');

export function ShareDialog({ craft, onClose }: { craft: Craft; onClose: () => void }) {
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { encodeCraft(craft).then(setCode, () => setNote('Kode rover gagal dibuat. Coba lagi.')); }, []);
  const link = code && linkFor(code);
  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setNote(done);
    } catch {
      box.current!.value = text;
      box.current!.select();
      setNote('Browser menolak menyalin. Teksnya sudah dipilih, salin secara manual.');
    }
  };
  const send = () => navigator.share({ title: craft.name, text: `Coba rover ${craft.name} di Rover Craft`, url: link }).catch((e) => { if (e.name !== 'AbortError') setNote('Menu berbagi gagal dibuka. Salin link-nya saja.'); });
  return (
    <Dialog title={`Bagikan ${craft.name}`} onClose={onClose}>
      <p class="note">Yang membuka link ini mendapat salinan rover ini, lengkap dengan wiring-nya. Perubahanmu setelah ini tidak ikut terkirim.</p>
      <input ref={box} class="code" aria-label="Link rover" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
      <div class="actions">
        {'share' in navigator && <button class="brick yellow" disabled={!code} onClick={send}>Kirim</button>}
        <button class="brick white" disabled={!code} onClick={() => copy(link, 'Link tersalin.')}>Salin link</button>
        <button class="brick white" disabled={!code} onClick={() => copy(code, 'Kode tersalin. Penerima menempelkannya di Simpanan.')}>Salin kode</button>
      </div>
      {note && <p class="toast" role="status">{note}</p>}
    </Dialog>
  );
}

/** Paste a code, or save and restore everything as a file. Sits below the list of rovers. */
export function Transfer({ onImport }: { onImport: () => void }) {
  const [text, setText] = useState('');
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const take = async () => {
    try {
      importCraft(await decodeCraft(text));
      onImport();
    } catch (e) {
      setNote({ bad: true, text: why(e) });
    }
  };
  const save = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([backup()], { type: 'application/json' }));
    a.download = `rover-craft-cadangan-${new Date().toLocaleDateString('sv')}.json`; // Swedish dates are YYYY-MM-DD
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
    setNote({ bad: false, text: 'Cadangan diunduh. Simpan file itu di tempat lain, misalnya Google Drive.' });
  };
  const load = async (f: File | undefined) => {
    if (!f) return;
    try {
      if (f.size > 20_000_000) throw new ShareError('File ini terlalu besar untuk cadangan Rover Craft.');
      const m = restore(await f.text());
      const parts = [`${m.added} rover ditambahkan`, m.same && `${m.same} sudah ada`, m.scores && `${m.scores} rekor ditambahkan`, m.bad && `${m.bad} rover rusak dilewati`];
      setNote({ bad: false, text: `${parts.filter(Boolean).join(', ')}.` });
    } catch (e) {
      setNote({ bad: true, text: why(e) });
    }
    file.current!.value = '';
  };
  return (
    <>
      <h3>Impor dari teman</h3>
      <form class="paste" onSubmit={(e) => { e.preventDefault(); void take(); }}>
        <input id="import-code" class="code" aria-label="Link atau kode rover" placeholder="Tempel link atau kode rover" autocomplete="off" value={text} onInput={(e) => { setText(e.currentTarget.value); setNote(null); }} />
        <button disabled={!text.trim()}>Impor</button>
      </form>
      <h3>Cadangan</h3>
      <p class="note">Satu file berisi semua rover dan rekor di browser ini. Memulihkannya hanya menambah, tidak menimpa rover yang sudah ada.</p>
      <div class="actions">
        <button onClick={save}>Unduh cadangan</button>
        <button onClick={() => file.current!.click()}>Pulihkan dari file</button>
        <input ref={file} id="restore-file" type="file" accept=".json,application/json" hidden onChange={(e) => load(e.currentTarget.files?.[0])} />
      </div>
      {note && <p class={`toast ${note.bad ? 'bad' : ''}`} role="status">{note.text}</p>}
    </>
  );
}

/** Someone opened a rover link. Nothing is saved until they say so. */
export function Incoming({ onOpen }: { onOpen: () => void }) {
  const [code, setCode] = useState(codeInUrl);
  const [got, setGot] = useState<Craft | string | null>(null);
  useEffect(() => {
    const f = () => setCode(codeInUrl());
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  useEffect(() => {
    setGot(null);
    if (code) decodeCraft(code).then(setGot, (e) => setGot(why(e)));
  }, [code]);
  if (!code || !got) return null;
  const close = () => { clearUrl(); setCode(null); };
  if (typeof got === 'string') return <Dialog title="Link rover tidak bisa dibuka" onClose={close}><p>{got}</p></Dialog>;
  const need = missing(got);
  return (
    <Dialog title="Ada rover untukmu" onClose={close}>
      <ul class="shelf gift"><li><i style={{ background: got.color }} /><span><b>{got.name}</b><small>{craftLine(got)}</small></span></li></ul>
      {need.length > 0 && <p class="note">Rover ini belum bisa jalan, masih butuh {need.join(' dan ')}.</p>}
      <p class="note">Rovermu yang lain tidak berubah.</p>
      <div class="actions">
        <button class="brick yellow" onClick={() => { importCraft(got); close(); onOpen(); }}>Simpan dan buka</button>
        <button class="brick white" onClick={close}>Tidak usah</button>
      </div>
    </Dialog>
  );
}
