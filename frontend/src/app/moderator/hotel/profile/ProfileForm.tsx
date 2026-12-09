/* eslint-disable @next/next/no-img-element -- hotel photos are served by the backend through the /uploads rewrite */
'use client';

import { useState } from 'react';
import { useSubmit } from '@/components/dashboard/useSubmit';
import { Alert, ConfirmButton, FieldError } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import type { Hotel } from '@/lib/hotel-types';
import type { City } from '@/lib/types';

const MAX_PHOTOS = 5;

/** HTL-01 edit the hotel profile; GEN-08 photos (JPG/PNG, max 5 MB each, at most 5). */
export function ProfileForm({ hotel, cities }: { hotel: Hotel; cities: City[] }) {
  const info = useSubmit();
  const photos = useSubmit();
  const [f, setF] = useState({
    name: hotel.name,
    address: hotel.address,
    cityId: hotel.cityId,
    description: hotel.description ?? '',
    starRating: hotel.starRating ? String(hotel.starRating) : '',
    amenities: (hotel.amenities ?? []).join(', '),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState('');
  const full = hotel.images.length >= MAX_PHOTOS;

  function validate() {
    const e: Record<string, string> = {};
    if (!f.name.trim()) e.name = 'Enter the hotel name.';
    else if (f.name.trim().length > 120) e.name = 'At most 120 characters.';
    if (!f.address.trim()) e.address = 'Enter the address.';
    if (!f.cityId) e.cityId = 'Choose the city.';
    if (f.description.length > 2000) e.description = 'At most 2000 characters.';
    const amenities = splitAmenities(f.amenities);
    if (amenities.length > 30) e.amenities = 'At most 30 amenities.';
    else if (amenities.some((a) => a.length > 50)) e.amenities = 'Each amenity can be at most 50 characters.';
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0] ?? null;
    setFileError('');
    if (picked && !['image/jpeg', 'image/png'].includes(picked.type)) setFileError('Only JPG or PNG images are allowed.');
    else if (picked && picked.size > 5 * 1024 * 1024) setFileError('The image must be 5 MB or smaller.');
    setFile(picked);
  }

  const err = (k: string) => errors[k] ?? info.fieldErrors[k];

  return (
    <div className="stack">
      <form
        className="card form"
        style={{ maxWidth: 640 }}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!validate()) return;
          void info.run(
            () =>
              apiFetch(`/api/hotels/${hotel._id}`, {
                method: 'PATCH',
                body: {
                  name: f.name.trim(),
                  address: f.address.trim(),
                  cityId: f.cityId,
                  description: f.description.trim(),
                  amenities: splitAmenities(f.amenities),
                  ...(f.starRating ? { starRating: Number(f.starRating) } : {}),
                },
              }),
            'Profile saved.',
          );
        }}
      >
        <h2 style={{ margin: 0 }}>Hotel details</h2>
        <div className="field">
          <label htmlFor="name">Hotel name</label>
          <input id="name" value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} aria-invalid={!!err('name')} />
          <FieldError error={err('name')} />
        </div>
        <div className="field">
          <label htmlFor="address">Address</label>
          <input id="address" value={f.address} maxLength={250} onChange={(e) => setF({ ...f, address: e.target.value })} aria-invalid={!!err('address')} />
          <FieldError error={err('address')} />
        </div>
        <div className="form-inline">
          <div className="field">
            <label htmlFor="cityId">City</label>
            <select id="cityId" value={f.cityId} onChange={(e) => setF({ ...f, cityId: e.target.value })} aria-invalid={!!err('cityId')}>
              {!cities.some((c) => c.cityId === f.cityId) && <option value={f.cityId}>{hotel.cityName}</option>}
              {cities.map((c) => (
                <option key={c.cityId} value={c.cityId}>
                  {c.name} ({c.countryCode})
                </option>
              ))}
            </select>
            <FieldError error={err('cityId')} />
          </div>
          <div className="field">
            <label htmlFor="starRating">Star class</label>
            <select id="starRating" value={f.starRating} onChange={(e) => setF({ ...f, starRating: e.target.value })}>
              <option value="">Not set</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} star{n === 1 ? '' : 's'}
                </option>
              ))}
            </select>
            <FieldError error={err('starRating')} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="description">Description</label>
          <textarea id="description" rows={4} maxLength={2000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          <FieldError error={err('description')} />
        </div>
        <div className="field">
          <label htmlFor="amenities">Amenities (separated by commas)</label>
          <input id="amenities" value={f.amenities} placeholder="WiFi, Pool, Breakfast" onChange={(e) => setF({ ...f, amenities: e.target.value })} aria-invalid={!!err('amenities')} />
          <FieldError error={err('amenities')} />
        </div>
        <Alert>{info.error}</Alert>
        <Alert kind="success">{info.success}</Alert>
        <div>
          <button className="btn" disabled={info.busy}>
            {info.busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>

      <section className="card stack">
        <h2 style={{ margin: 0 }}>
          Photos ({hotel.images.length}/{MAX_PHOTOS})
        </h2>
        {hotel.images.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>
            No photos yet. The first photo is shown in search results.
          </p>
        ) : (
          <div className="row" style={{ alignItems: 'flex-start' }}>
            {hotel.images.map((img, i) => (
              <div key={img._id} className="stack" style={{ gap: 0 }}>
                <img src={img.url} alt={`Hotel photo ${i + 1}`} style={{ width: 160, height: 110, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)' }} />
                <div style={{ marginTop: 6 }}>
                  <ConfirmButton message="Delete this photo?" onConfirm={() => photos.run(() => apiFetch(`/api/hotels/${hotel._id}/images/${img._id}`, { method: 'DELETE' }), 'Photo deleted.')}>
                    Delete
                  </ConfirmButton>
                </div>
              </div>
            ))}
          </div>
        )}
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            if (full) return setFileError(`A hotel can have at most ${MAX_PHOTOS} photos. Delete one first.`);
            if (!file || fileError) return setFileError(fileError || 'Choose an image first.');
            const fd = new FormData();
            fd.append('file', file);
            void photos.run(() => apiFetch(`/api/hotels/${hotel._id}/images`, { method: 'POST', body: fd }), 'Photo uploaded.').then((ok) => {
              if (ok) {
                setFile(null);
                (e.target as HTMLFormElement).reset();
              }
            });
          }}
        >
          <div className="field">
            <label htmlFor="photo">Upload a photo (JPG or PNG, up to 5 MB)</label>
            <input id="photo" type="file" accept="image/jpeg,image/png" onChange={pick} disabled={full} />
            <FieldError error={fileError} />
          </div>
          <Alert>{photos.error}</Alert>
          <Alert kind="success">{photos.success}</Alert>
          <div>
            <button className="btn" disabled={photos.busy || full}>
              {photos.busy ? 'Uploading…' : 'Upload photo'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function splitAmenities(s: string) {
  return [...new Set(s.split(',').map((a) => a.trim()).filter(Boolean))];
}
