// Only same-origin recordings in the application's dedicated audio directory.
export function trustedRecording(path: string | null): string | null {
  if (
    !path ||
    !/^\/audio\/[a-zA-Z0-9/_-]+\.(mp3|wav|ogg|m4a)$/i.test(path) ||
    path.includes('..')
  )
    return null;
  return path;
}
