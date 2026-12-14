import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { config } from '../config';
import { company } from '../data/site';

/** Link into the shop. Uses the separate shop URL when configured, else the in-app /shop route. */
export function ShopLink({ to, children, ...rest }) {
  if (config.shopUrl) return <a href={config.shopUrl + to} {...rest}>{children}</a>;
  return <Link to={to} {...rest}>{children}</Link>;
}

export function PageHero({ title, subtitle, crumb }) {
  return (
    <header className="page-hero">
      <div className="container">
        {crumb && <p className="crumb">{crumb}</p>}
        <h1>{title}</h1>
        {subtitle && <p className="lead">{subtitle}</p>}
      </div>
    </header>
  );
}

export function Section({ title, intro, children, tone, id }) {
  return (
    <section className={`section ${tone === 'warm' ? 'section-warm' : ''}`} id={id}>
      <div className="container">
        {title && <h2 className="section-title">{title}</h2>}
        {intro && <p className="section-intro">{intro}</p>}
        {children}
      </div>
    </section>
  );
}

export function EmptyState({ title, children }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <p>{children}</p>
      <ContactButtons />
    </div>
  );
}

export function ContactButtons({ message = 'Hello, I would like to know more about Jayakrishna Flour Mill.' }) {
  return (
    <div className="btn-row">
      <a className="btn btn-primary" href={`mailto:${company.email}`}>Email us</a>
      {company.whatsapp && (
        <a className="btn btn-outline" href={`https://wa.me/${company.whatsapp}?text=${encodeURIComponent(message)}`}>WhatsApp</a>
      )}
      {company.phone && <a className="btn btn-outline" href={`tel:${company.phone}`}>Call</a>}
    </div>
  );
}

export function SpecTable({ specs }) {
  return (
    <table className="spec-table">
      <tbody>
        {specs.map(([k, v]) => (
          <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

export function Notice({ kind = 'info', children }) {
  return <div className={`notice notice-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;
}

export function Loading() {
  return <div className="loading" aria-busy="true">Loading…</div>;
}

/**
 * One confirmation dialog for the whole admin panel.
 * - Clicking the dark area outside the box does nothing (it never confirms, and never closes by accident).
 * - Escape or the Cancel button closes it. Both are ignored while `busy`.
 * - Focus starts on Cancel, so a stray Enter key press cannot confirm.
 * `rows` is a list of [label, value] pairs shown as a plain table of facts.
 */
export function ConfirmModal({ open, title, question, rows = [], note, cancelLabel = 'Cancel', confirmLabel, danger = false, busy = false, onCancel, onConfirm }) {
  const cancelRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.activeElement;
    cancelRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onCancel();
      if (e.key === 'Tab') { // keep keyboard focus inside the box
        const els = [...document.querySelectorAll('.modal-box button:not([disabled])')];
        if (!els.length) return;
        const first = els[0], last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [open, busy, onCancel]);

  if (!open) return null;
  return (
    <div className="modal-backdrop">
      <div className="modal-box" role="dialog" aria-modal="true" aria-labelledby="modal-title" aria-busy={busy}>
        <h2 id="modal-title" className="modal-title">{title}</h2>
        {question && <p className="modal-question">{question}</p>}
        {rows.length > 0 && (
          <dl className="modal-facts">
            {rows.map(([k, v, strong]) => (
              <div key={k} className={strong ? 'modal-fact modal-fact-strong' : 'modal-fact'}><dt>{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
        )}
        {note && <p className="modal-note">{note}</p>}
        {busy && <p className="modal-note modal-busy" role="status">Updating… please wait.</p>}
        <div className="modal-actions">
          <button type="button" ref={cancelRef} className="btn btn-outline modal-btn" disabled={busy} onClick={onCancel}>{cancelLabel}</button>
          <button type="button" className={`btn modal-btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={busy} onClick={onConfirm}>{busy ? 'Please wait…' : confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

/** Small pop-up message in the corner. `toast` is { kind: 'ok' | 'error', text } or null. */
export function Toast({ toast, onClose }) {
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(onClose, toast.kind === 'error' ? 9000 : 5000);
    return () => clearTimeout(t);
  }, [toast, onClose]);
  if (!toast) return null;
  return (
    <div className={`toast toast-${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'}>
      <span>{toast.text}</span>
      <button type="button" className="toast-x" onClick={onClose} aria-label="Close message">×</button>
    </div>
  );
}
