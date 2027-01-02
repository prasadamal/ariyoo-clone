// Removes everything a person uploaded, then the account. Kept apart from index.ts so that it can be tested without a server
// (apps/wayfare-mobile/src/lib/__tests__/remove-account.test.ts). The same order as the app's own "Delete account"
// (src/social/profiles.ts): files first, looked at again, and only when none is left the account, which takes every row with it.

type Failed = { message: string } | null;
type Listed = { name: string; id: string | null };
export type Cloud = {
  storage: {
    from(bucket: string): {
      list(prefix: string, options: { limit: number; offset: number }): Promise<{ data: Listed[] | null; error: Failed }>;
      remove(paths: string[]): Promise<{ error: Failed }>;
    };
  };
  auth: { admin: { deleteUser(id: string): Promise<{ error: Failed }> } };
};

/** What people upload lies in a folder named after them, in each of these. */
export const OWN_BUCKETS = ['entry-media', 'avatars', 'post-media', 'chat-media'];
const PAGE = 1000;
const AT_ONCE = 100;

async function filesOf(cloud: Cloud, bucket: string, prefix: string): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await cloud.storage.from(bucket).list(prefix, { limit: PAGE, offset });
    if (error) throw new Error(`list ${bucket}: ${error.message}`);
    for (const item of data ?? []) {
      // A folder has no id in a listing.
      if (item.id) out.push(`${prefix}/${item.name}`);
      else out.push(...(await filesOf(cloud, bucket, `${prefix}/${item.name}`)));
    }
    if (!data || data.length < PAGE) return out;
  }
}

async function removeFiles(cloud: Cloud, bucket: string, paths: string[]) {
  for (let i = 0; i < paths.length; i += AT_ONCE) {
    const { error } = await cloud.storage.from(bucket).remove(paths.slice(i, i + AT_ONCE));
    if (error) throw new Error(`remove ${bucket}: ${error.message}`);
  }
}

/** `shareIds`: of the person's shared journeys, whose link pictures lie by themselves. Throws when anything is left: run again. */
export async function removeAccount(cloud: Cloud, userId: string, shareIds: string[]) {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(userId)) throw new Error('not a person');
  let files = 0;
  for (const bucket of OWN_BUCKETS) {
    const paths = await filesOf(cloud, bucket, userId);
    await removeFiles(cloud, bucket, paths);
    files += paths.length;
    if (paths.length && (await filesOf(cloud, bucket, userId)).length) throw new Error(`files left in ${bucket}`);
  }
  await removeFiles(cloud, 'story-cards', shareIds.map(id => `${id}.jpg`));
  const { error } = await cloud.auth.admin.deleteUser(userId);
  if (error) throw new Error(`account: ${error.message}`);
  return { files };
}
