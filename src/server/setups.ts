import { auth } from '@wix/essentials';
import { items } from '@wix/data';
import { SETUPS } from './config';
import { HttpError } from './http';
import { cleanProps, widgetSpec, type Setup, type WidgetId } from '../shared/widgets';

const query = auth.elevate(items.query);
const get = auth.elevate(items.get);
const insert = auth.elevate(items.insert);
const update = auth.elevate(items.update);
const remove = auth.elevate(items.remove);

const MAX = 200;

type Row = { _id?: string; name?: string; widget?: string; props?: Record<string, unknown>; _updatedDate?: Date | string };

function shape(r: Row): Setup | null {
  const spec = widgetSpec(String(r.widget ?? ''));
  if (!spec || !r._id) return null;
  const at = r._updatedDate ? new Date(r._updatedDate) : null;
  return { id: r._id, widget: spec.id, name: String(r.name ?? ''), props: cleanProps(spec.id, r.props), updatedAt: at && !Number.isNaN(at.getTime()) ? at.toISOString() : '' };
}

export async function listSetups(widget?: string): Promise<Setup[]> {
  let q = query(SETUPS).descending('_updatedDate').limit(MAX);
  if (widget) q = q.eq('widget', widget);
  const r = await q.find({ consistentRead: true });
  return (r.items as Row[]).map(shape).filter((x): x is Setup => x !== null);
}

export async function saveSetup(input: { id?: string; widget: string; name: string; props: unknown }): Promise<Setup> {
  const spec = widgetSpec(input.widget);
  if (!spec) throw new HttpError(400, 'Which widget is this setup for?', 'bad_widget');
  const name = input.name.replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!name) throw new HttpError(400, 'Give the setup a name.', 'no_name');
  const props = cleanProps(spec.id, input.props);
  if (input.id) {
    const cur = (await get(SETUPS, input.id).catch(() => null)) as Row | null;
    if (!cur?._id) throw new HttpError(404, 'This setup was deleted. Save it as a new one.', 'not_found');
    if (cur.widget !== spec.id) throw new HttpError(400, 'This setup is for another widget.', 'bad_widget');
    return shape((await update(SETUPS, { ...cur, _id: cur._id, name, widget: spec.id as WidgetId, props })) as Row)!;
  }
  const count = (await query(SETUPS).limit(1).find()).totalCount ?? 0;
  if (count >= MAX) throw new HttpError(409, `You have ${MAX} saved setups. Delete some before saving more.`, 'too_many');
  return shape((await insert(SETUPS, { name, widget: spec.id, props })) as Row)!;
}

export async function removeSetup(id: string): Promise<void> {
  if (!id) throw new HttpError(400, 'Which setup?', 'no_id');
  await remove(SETUPS, id).catch(() => undefined);
}
