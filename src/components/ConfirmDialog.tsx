import { useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useFocusTrap } from '../hooks/useFocusTrap';

type Props = {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
};

/**
 * Confirmation gate for anything with an external effect. Nothing is dialled,
 * sent or copied before the user presses the confirm button.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  onConfirm,
  onClose,
  children,
}: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useFocusTrap(panelRef, open, onClose);

  if (!open) return null;

  // Rendered at the end of <body> so the dialog is not nested inside the list
  // item that opened it, and so it sits above every stacking context.
  return createPortal(
    <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="dialog"
        tabIndex={-1}
      >
        <h3 id={titleId} className="dialog__title">
          {title}
        </h3>
        <div id={descriptionId} className="dialog__body">
          {description}
          {children}
        </div>
        <p className="dialog__note">
          SahaayAI never places a call or sends a message for you. You stay in control of what
          happens next.
        </p>
        <div className="dialog__actions">
          <button type="button" className="button button--ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="button button--primary" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
