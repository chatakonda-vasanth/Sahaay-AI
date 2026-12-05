type Props = { message: string };

/**
 * A single polite live region for asynchronous state changes. Empty text is
 * rendered so screen readers keep the region in the accessibility tree.
 */
export function StatusRegion({ message }: Props) {
  return (
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      {message}
    </p>
  );
}
