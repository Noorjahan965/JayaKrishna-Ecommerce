import React, { useEffect } from 'react';

/**
 * Reusable Confirmation Modal designed for clarity and ease of use,
 * especially for older staff members.
 *
 * Features:
 * - High-contrast overlay and clearly visible centered modal.
 * - Large readable typography.
 * - Prominent, distinctly styled Cancel and Confirm buttons.
 * - Accidental outside clicks DO NOT confirm (they close safely or are ignored).
 * - Buttons are disabled with a busy indicator during processing.
 * - ESC key safely closes without executing.
 */
export default function ConfirmModal({
  isOpen,
  title,
  message,
  subMessage,
  details = [], // Array of { label, value, highlight, isAmount, isStatus }
  questionBelow = false,
  confirmText = 'Confirm & Update',
  cancelText = 'Cancel',
  confirmVariant = 'primary', // 'primary' | 'danger' | 'success'
  busy = false,
  busyText = 'Processing…',
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !busy) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, busy, onCancel]);

  if (!isOpen) return null;

  // Prevent clicks inside the modal from bubbling to the backdrop
  const handleCardClick = (e) => {
    e.stopPropagation();
  };

  // Backdrop click safely closes modal without confirming anything
  const handleBackdropClick = () => {
    if (!busy) {
      onCancel();
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={handleBackdropClick}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div className="modal-dialog" onClick={handleCardClick}>
        <div className="modal-header">
          <h2 id="modal-title" className="modal-title">
            {title}
          </h2>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close modal"
          >
            ×
          </button>
        </div>

        <div className="modal-body">
          {message && !questionBelow && <p className="modal-question">{message}</p>}
          {subMessage && !questionBelow && <p className="modal-submessage muted">{subMessage}</p>}

          {details && details.length > 0 && (
            <div className="modal-info-box">
              <table className="modal-info-table">
                <tbody>
                  {details.map((item, idx) => (
                    <tr
                      key={idx}
                      className={item.highlight ? 'modal-row-highlight' : ''}
                    >
                      <th scope="row" className="modal-info-label">
                        {item.label}:
                      </th>
                      <td
                        className={`modal-info-val ${
                          item.highlight ? 'val-highlight' : ''
                        }`}
                      >
                        {item.value}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {message && questionBelow && (
            <p className="modal-question" style={{ marginTop: 18, marginBottom: 8 }}>
              {message}
            </p>
          )}
          {subMessage && questionBelow && (
            <p className="modal-submessage muted">{subMessage}</p>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-outline modal-btn modal-btn-cancel"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelText}
          </button>
          <button
            type="button"
            className={`btn modal-btn modal-btn-confirm ${
              confirmVariant === 'danger'
                ? 'modal-btn-danger'
                : confirmVariant === 'success'
                ? 'modal-btn-success'
                : 'btn-primary'
            }`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? busyText : confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
