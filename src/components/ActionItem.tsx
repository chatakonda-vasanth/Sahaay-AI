import { useEffect, useRef, useState } from 'react';
import type { Action } from '../core/schema';
import { telHref } from '../lib/format';
import { ConfirmDialog } from './ConfirmDialog';

type Props = { action: Action; index: number };

function priorityLabel(priority: number): string {
  return priority >= 8 ? 'Do first' : priority >= 5 ? 'Do next' : 'If you can';
}

/**
 * Contacts are shown as plain numbers until the user confirms. Only then does a
 * tel: link exist, so a mis-tap cannot start a call.
 */
export function ActionItem({ action, index }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const revealedRef = useRef<HTMLDivElement>(null);

  // Confirming unmounts both the dialog and the button that opened it, so
  // without this keyboard focus would fall back to the document body.
  useEffect(() => {
    if (revealed) revealedRef.current?.focus();
  }, [revealed]);
  const gated = action.externalEffect || action.requiresConfirmation;
  const hasContacts = action.contacts.length > 0;

  const copy = async () => {
    const text = [
      action.title,
      action.detail,
      ...action.contacts.map((contact) => `${contact.name}: ${contact.phone}`),
    ].join('\n');
    try {
      if (!navigator.clipboard) throw new Error('no clipboard');
      await navigator.clipboard.writeText(text);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  };

  return (
    <li className="action">
      <div className="action__head">
        <h4 className="action__title">
          <span className="action__index" aria-hidden="true">
            {index + 1}
          </span>
          {action.title}
        </h4>
        <span className="chip chip--neutral">
          {priorityLabel(action.priority)} - priority {action.priority}/10
        </span>
      </div>
      <p className="action__detail">{action.detail}</p>
      <p className="action__why">
        <span className="action__label">Why:</span> {action.rationale}
      </p>

      {hasContacts ? (
        <ul className="contacts">
          {action.contacts.map((contact) => (
            <li key={contact.id}>
              <span className="contacts__name">{contact.name}</span>
              <span className="contacts__phone">{contact.phone}</span>
              <span className="contacts__note">{contact.note}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {gated ? (
        <div className="action__gate">
          {!revealed ? (
            <button
              type="button"
              className="button button--secondary button--small"
              onClick={() => setConfirming(true)}
              aria-haspopup="dialog"
            >
              {hasContacts ? 'Show calling options' : 'Show this step'}
            </button>
          ) : (
            <div
              className="action__revealed"
              role="status"
              tabIndex={-1}
              ref={revealedRef}
              aria-label="Calling options"
            >
              {hasContacts ? (
                <ul className="call-links">
                  {action.contacts.map((contact) => (
                    <li key={contact.id}>
                      <a className="button button--primary button--small" href={telHref(contact.phone)}>
                        Call {contact.name} ({contact.phone})
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="hint">
                  Copy the step and send it to the person who can act on it. Nothing is sent
                  automatically.
                </p>
              )}
              <div className="action__copy">
                <button type="button" className="button button--ghost button--small" onClick={() => void copy()}>
                  Copy this step
                </button>
                <span className="hint hint--inline" aria-live="polite">
                  {copyState === 'copied'
                    ? 'Copied to your clipboard.'
                    : copyState === 'failed'
                      ? 'Copying is not available here. Select the text instead.'
                      : ''}
                </span>
              </div>
            </div>
          )}
        </div>
      ) : null}

      <ConfirmDialog
        open={confirming}
        title={action.title}
        description={
          <>
            <p>{action.detail}</p>
            {hasContacts ? (
              <p>
                Confirming lets you open your phone app with{' '}
                {action.contacts.map((contact) => `${contact.name} (${contact.phone})`).join(' or ')}.
                Nothing is dialled until you choose a number there.
              </p>
            ) : (
              <p>
                Confirming reveals the step and a copy button so you can pass it on yourself. Nothing
                is sent automatically.
              </p>
            )}
          </>
        }
        confirmLabel={hasContacts ? 'I understand, show numbers' : 'I understand, show step'}
        onConfirm={() => {
          setRevealed(true);
          setConfirming(false);
        }}
        onClose={() => setConfirming(false)}
      />
    </li>
  );
}
