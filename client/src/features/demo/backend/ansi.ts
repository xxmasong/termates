const ESC = '\u001b[';

const wrap =
  (open: string) =>
  (text: string): string =>
    `${ESC}${open}m${text}${ESC}0m`;

export const ansi = {
  blue: wrap('34'),
  bold: wrap('1'),
  cyan: wrap('36'),
  dim: wrap('2'),
  gray: wrap('90'),
  green: wrap('32'),
  magenta: wrap('35'),
  red: wrap('31'),
  yellow: wrap('33'),
  bgGreen: wrap('42;30'),
  bgRed: wrap('41;97'),
};

export const CRLF = '\r\n';

/** Lines joined with terminal newlines, ending on a fresh line. */
export const lines = (...rows: string[]): string => `${rows.join(CRLF)}${CRLF}`;

// eslint-disable-next-line no-control-regex
const ANSI_PATTERN = /\u001b\[[0-9;?]*[A-Za-z]/g;

export const stripAnsi = (text: string): string => text.replace(ANSI_PATTERN, '');

/** The last non-empty line of terminal output, as plain text. */
export const lastLine = (text: string): string => {
  const rows = stripAnsi(text)
    .split(/\r?\n|\r/)
    .map((row) => row.trim())
    .filter(Boolean);
  return rows[rows.length - 1] ?? '';
};
