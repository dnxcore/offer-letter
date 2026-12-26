// The made-up letter and date that the demo and the recorded testnet run use.

export function sampleLetter(start: Date): string {
  const day = start.toLocaleDateString('en-GB', { dateStyle: 'long' });
  return [
    'Offer of employment (sample, for testing only)',
    '',
    'Dear Neha,',
    '',
    'We are pleased to offer you the role of Product Designer at Example Studio.',
    `Your first day is ${day}. Your salary is $72,000 a year.`,
    '',
    'With this offer we have locked a $2,000 break fee. If we withdraw the offer after you',
    'accept it, the fee is paid to you.',
    '',
    'Yours sincerely,',
    'Example Studio',
  ].join('\n');
}

/** Next Monday at 09:00, at least two days off. */
export function nextMonday(from: Date = new Date()): Date {
  const date = new Date(from);
  date.setHours(9, 0, 0, 0);
  date.setDate(date.getDate() + 2);
  while (date.getDay() !== 1) date.setDate(date.getDate() + 1);
  return date;
}
