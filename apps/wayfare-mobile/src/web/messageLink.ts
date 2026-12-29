/** iPhones take several numbers only in a form of their own; everything else knows sms:1,2?body= (tested). */
export function messageLink(phones: readonly string[], message: string, iphone: boolean): string {
  const body = encodeURIComponent(message);
  if (!iphone) return `sms:${phones.join(',')}?body=${body}`;
  return phones.length > 1 ? `sms:/open?addresses=${phones.map(encodeURIComponent).join(',')}&body=${body}` : `sms:${phones[0] ?? ''}&body=${body}`;
}
