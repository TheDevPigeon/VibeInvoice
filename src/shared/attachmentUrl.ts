/** URL the UI uses to display an attachment: the read-only cea-file protocol (the Android build replaces this file). */
export const attachmentUrl = (relativePath: string) =>
  `cea-file://attachments/${relativePath.split('/').pop()}`
