// Runtime tuning for the M4 liveness path.
// These two values only decide how quickly a silent holder is noticed. They
// never touch a version, a record or a single character of content, so they are
// deliberately kept out of the server configuration object: the takeover path
// owns them, and a demo can change them through the environment without a
// rebuild and without editing a file another owner maintains.
//
// Every reader falls back to the documented default instead of throwing. A
// mistyped number must not stop the process: the default is always safe, and the
// reason is printed once so the operator can see why the demo feels slower.

export function readPositiveIntegerFromEnvironment(
  environmentKey: string,
  fallbackValue: number,
): number {
  const rawValue: string | undefined = process.env[environmentKey];
  if (rawValue === undefined) return fallbackValue;
  const parsedValue: number = Number.parseInt(rawValue, 10);
  if (Number.isNaN(parsedValue) || parsedValue <= 0) {
    process.stderr.write(
      `Ignoring ${environmentKey}="${rawValue}": expected a positive integer, using ${fallbackValue}.\n`,
    );
    return fallbackValue;
  }
  return parsedValue;
}
