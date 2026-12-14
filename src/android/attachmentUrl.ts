/** Phone build of src/shared/attachmentUrl.ts: Java serves attachments under the page's own origin. */
export const attachmentUrl = (relativePath: string) =>
  `/cea-file/attachments/${relativePath.split('/').pop()}`
