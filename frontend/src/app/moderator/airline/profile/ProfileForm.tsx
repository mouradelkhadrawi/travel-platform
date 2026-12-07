'use client';

import { useState } from 'react';
import { useSubmit } from '@/components/dashboard/useSubmit';
import { Alert, FieldError } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import type { Airline } from '@/lib/flight-types';

/** FLT-01: edit name / code; GEN-08: upload one logo (JPG/PNG, max 5 MB, replaces the old one). */
export function ProfileForm({ airline }: { airline: Airline }) {
  const info = useSubmit();
  const logo = useSubmit();
  const [name, setName] = useState(airline.name);
  const [code, setCode] = useState(airline.code);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState('');

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] ?? null;
    setFileError('');
    if (f && !['image/jpeg', 'image/png'].includes(f.type)) setFileError('Only JPG or PNG images are allowed.');
    else if (f && f.size > 5 * 1024 * 1024) setFileError('The image must be 5 MB or smaller.');
    setFile(f);
  }

  return (
    <div className="stack">
      <form
        className="card form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void info.run(() => apiFetch(`/api/airlines/${airline._id}`, { method: 'PATCH', body: { name: name.trim(), code: code.trim().toUpperCase() } }), 'Profile saved.');
        }}
      >
        <h2 style={{ margin: 0 }}>Airline details</h2>
        <div className="field">
          <label htmlFor="name">Airline name</label>
          <input id="name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
          <FieldError error={info.fieldErrors.name} />
        </div>
        <div className="field">
          <label htmlFor="code">Airline code (2–3 letters or digits)</label>
          <input id="code" value={code} maxLength={3} onChange={(e) => setCode(e.target.value)} style={{ width: 100 }} />
          <FieldError error={info.fieldErrors.code} />
        </div>
        <Alert>{info.error}</Alert>
        <Alert kind="success">{info.success}</Alert>
        <div>
          <button className="btn" disabled={info.busy}>
            {info.busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>

      <form
        className="card form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!file || fileError) return setFileError(fileError || 'Choose an image first.');
          const fd = new FormData();
          fd.append('file', file);
          void logo.run(() => apiFetch(`/api/airlines/${airline._id}/logo`, { method: 'POST', body: fd }), 'Logo uploaded.');
        }}
      >
        <h2 style={{ margin: 0 }}>Logo</h2>
        {airline.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- served by the backend through the /uploads rewrite
          <img src={airline.logoUrl} alt={`${airline.name} logo`} style={{ maxWidth: 160, maxHeight: 160, objectFit: 'contain', border: '1px solid var(--border)', borderRadius: 8 }} />
        ) : (
          <p className="muted small" style={{ margin: 0 }}>
            No logo yet.
          </p>
        )}
        <div className="field">
          <label htmlFor="logo">Upload a new logo (JPG or PNG, up to 5 MB)</label>
          <input id="logo" type="file" accept="image/jpeg,image/png" onChange={pick} />
          <FieldError error={fileError} />
        </div>
        <Alert>{logo.error}</Alert>
        <Alert kind="success">{logo.success}</Alert>
        <div>
          <button className="btn" disabled={logo.busy}>
            {logo.busy ? 'Uploading…' : 'Upload logo'}
          </button>
        </div>
      </form>
    </div>
  );
}
