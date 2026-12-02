import type { APIRoute } from '@wix/custom-extensions/types';
import { body, handle, owner, str } from '../../server/http';
import { listSetups, removeSetup, saveSetup } from '../../server/setups';

export const GET: APIRoute = handle(async () => {
  await owner();
  return { setups: await listSetups() };
});

export const POST: APIRoute = handle(async ({ request }) => {
  await owner();
  const b = await body(request);
  return saveSetup({ id: str(b.id, 100) || undefined, widget: str(b.widget, 40), name: str(b.name, 200), props: b.props });
});

export const DELETE: APIRoute = handle(async ({ request }) => {
  await owner();
  await removeSetup(str(new URL(request.url).searchParams.get('id'), 100));
  return { deleted: true };
});
