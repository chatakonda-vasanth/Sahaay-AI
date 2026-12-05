import { useId, useRef, useState, type RefObject } from 'react';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_BYTES,
  MAX_TEXT_CHARS,
  MIN_TEXT_CHARS,
  type AllowedImageMimeType,
} from '../core/limits';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';

export type DraftImage = {
  name: string;
  mimeType: AllowedImageMimeType;
  dataBase64: string;
  previewUrl: string;
};

type Props = {
  text: string;
  onTextChange: (value: string) => void;
  onAppendTranscript: (value: string) => void;
  image: DraftImage | null;
  onImageChange: (image: DraftImage | null) => void;
  onSubmit: () => void;
  onCancel: () => void;
  loading: boolean;
  formError: string | null;
  aiConfigured: boolean | null;
  textareaRef: RefObject<HTMLTextAreaElement>;
};

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The image could not be read.'));
    reader.readAsDataURL(file);
  });
}

export function InputPanel({
  text,
  onTextChange,
  onAppendTranscript,
  image,
  onImageChange,
  onSubmit,
  onCancel,
  loading,
  formError,
  aiConfigured,
  textareaRef,
}: Props) {
  const textId = useId();
  const hintId = useId();
  const counterId = useId();
  const photoId = useId();
  const messageId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  const speech = useSpeechRecognition((transcript) => onAppendTranscript(transcript));
  const message = formError ?? fileError;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setFileError(null);
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type as AllowedImageMimeType)) {
      setFileError('Choose a JPEG, PNG or WebP image.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setFileError('That image is larger than 3 MB. Choose a smaller one.');
      return;
    }
    setReading(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      const comma = dataUrl.indexOf(',');
      if (comma < 0) throw new Error('bad data url');
      onImageChange({
        name: file.name || 'photo',
        mimeType: file.type as AllowedImageMimeType,
        dataBase64: dataUrl.slice(comma + 1),
        previewUrl: dataUrl,
      });
    } catch {
      setFileError('The image could not be read. Try another file.');
    } finally {
      setReading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const tooShort = text.trim().length < MIN_TEXT_CHARS;

  return (
    <section className="panel input-panel" aria-labelledby="input-heading">
      <h2 id="input-heading">Describe the situation</h2>
      <p className="hint">
        Write it the way you would say it. Fragments, mixed languages and missing details are fine -
        the gaps become questions.
      </p>

      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <div className="field">
          <label htmlFor={textId}>What is happening?</label>
          <textarea
            id={textId}
            ref={textareaRef}
            value={text}
            onChange={(event) => onTextChange(event.target.value)}
            rows={7}
            maxLength={MAX_TEXT_CHARS}
            placeholder="Example: the water is rising near the bridge and my grandmother is with me..."
            aria-describedby={`${hintId} ${counterId}${message ? ` ${messageId}` : ''}`}
            aria-invalid={Boolean(message)}
          />
          <p id={hintId} className="sr-only">
            Required. Describe people, place, what you can see and what you need.
          </p>
          <p id={counterId} className="field__meta">
            <span>
              {text.trim().length} characters{tooShort && text.length > 0 ? ' - add a little more' : ''}
            </span>
            <span>
              {text.length}/{MAX_TEXT_CHARS}
            </span>
          </p>
        </div>

        <div className="input-tools">
          <div className="input-tools__group">
            <button
              type="button"
              className={`button button--ghost button--small ${speech.listening ? 'is-listening' : ''}`}
              onClick={() => (speech.listening ? speech.stop() : speech.start())}
              aria-pressed={speech.listening}
              disabled={loading || !speech.supported}
            >
              <span aria-hidden="true">{speech.listening ? '■' : '●'}</span>{' '}
              {speech.listening ? 'Stop dictation' : 'Dictate instead'}
            </button>
            {!speech.supported ? (
              <span className="hint hint--inline">Voice input is not available in this browser.</span>
            ) : null}
          </div>

          <div className="input-tools__group">
            <input
              ref={fileInputRef}
              id={photoId}
              className="sr-only"
              type="file"
              accept={ALLOWED_IMAGE_MIME_TYPES.join(',')}
              onChange={(event) => void handleFile(event.target.files?.[0])}
              disabled={loading}
            />
            <label htmlFor={photoId} className="button button--ghost button--small">
              {reading ? 'Reading photo...' : image ? 'Replace photo' : 'Add a photo'}
            </label>
            {image ? (
              <button
                type="button"
                className="button button--ghost button--small"
                onClick={() => onImageChange(null)}
                disabled={loading}
              >
                Remove photo
              </button>
            ) : null}
          </div>
        </div>

        {speech.error ? <p className="hint hint--warn">{speech.error}</p> : null}

        {image ? (
          <figure className="attachment">
            <img src={image.previewUrl} alt="Preview of the photo you attached" width={96} height={96} />
            <figcaption>
              <span>{image.name}</span>
              <span className="hint">Sent for interpretation. It is not geotagged or verified.</span>
            </figcaption>
          </figure>
        ) : null}

        {message ? (
          <div className="alert" role="alert" id={messageId}>
            <p>{message}</p>
          </div>
        ) : null}

        <div className="form-actions">
          {/* Deliberately not disabled when the text is short: a disabled submit
              gives a keyboard or screen-reader user no explanation. */}
          <button type="submit" className="button button--primary" disabled={loading}>
            {loading ? 'Analysing...' : 'Get safe next steps'}
          </button>
          {loading ? (
            <button type="button" className="button button--ghost" onClick={onCancel}>
              Cancel
            </button>
          ) : null}
        </div>

        <p className="engine-line" aria-live="polite">
          <span className={`chip ${aiConfigured ? 'chip--ok' : 'chip--neutral'}`}>
            {aiConfigured === null
              ? 'Checking AI status'
              : aiConfigured
                ? 'Gemini interpretation enabled'
                : 'Deterministic analyzer only'}
          </span>{' '}
          {aiConfigured === false
            ? 'No model key is configured on the server. The same validation and evidence rules still apply.'
            : 'Your description is sent to the server for this analysis. Nothing is stored.'}
        </p>
      </form>
    </section>
  );
}
