import { useEffect, useState, type ComponentType } from 'react';
import { setPreview } from '../../../../../../shared/api';
import type { WidgetId } from '../../../../../../shared/widgets';
import { ViewModeContext } from '../../../../../../site/Frame';
import Clip from '../../../../../../site/widgets/Clip';
import Download from '../../../../../../site/widgets/Download';
import Player from '../../../../../../site/widgets/Player';
import Playlist from '../../../../../../site/widgets/Playlist';
import RecordWidget from '../../../../../../site/widgets/Record';
import Search from '../../../../../../site/widgets/Search';
import Summary from '../../../../../../site/widgets/Summary';
import Transcript from '../../../../../../site/widgets/Transcript';
import Upload from '../../../../../../site/widgets/Upload';

setPreview(true);

const COMPONENTS: Record<WidgetId, ComponentType<Record<string, string>>> = {
  player: Player as ComponentType<Record<string, string>>,
  transcript: Transcript as ComponentType<Record<string, string>>,
  search: Search as ComponentType<Record<string, string>>,
  playlist: Playlist as ComponentType<Record<string, string>>,
  summary: Summary as ComponentType<Record<string, string>>,
  download: Download as ComponentType<Record<string, string>>,
  clip: Clip as ComponentType<Record<string, string>>,
  record: RecordWidget as ComponentType<Record<string, string>>,
  upload: Upload as ComponentType<Record<string, string>>,
};

export const SAMPLE_ONLY: WidgetId[] = ['record', 'upload'];

export function useDebounced<T>(value: T, ms = 400): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [JSON.stringify(value), ms]);
  return v;
}

export default function Preview({ widget, values, height, sample = false }: { widget: WidgetId; values: Record<string, string>; height: number; sample?: boolean }) {
  const Component = COMPONENTS[widget];
  const props = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== ''));
  const key = [widget, values.source, values.transcription, values.code, values.tag].join('|');
  return (
    <ViewModeContext.Provider value={sample || SAMPLE_ONLY.includes(widget) ? 'Editor' : 'Site'}>
      <div style={{ height, overflow: 'auto', background: '#fff', color: '#162d3d', fontFamily: 'Madefor, "Helvetica Neue", Helvetica, Arial, sans-serif' }}>
        <Component key={key} {...props} />
      </div>
    </ViewModeContext.Provider>
  );
}
