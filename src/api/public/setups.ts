import type { APIRoute } from '@wix/custom-extensions/types';
import { handle, owner, str } from '../../server/http';
import { listSetups } from '../../server/setups';
import { allow } from '../../server/widgets';
import { widgetSpec } from '../../shared/widgets';

export const GET: APIRoute = handle(async ({ request }) => {
  const c = await owner();
  allow(c, 'setups', 30);
  const spec = widgetSpec(str(new URL(request.url).searchParams.get('widget'), 40));
  if (!spec) return { setups: [] };
  return { setups: (await listSetups(spec.id)).map(({ id, name, props, updatedAt }) => ({ id, name, props, updatedAt })) };
});
