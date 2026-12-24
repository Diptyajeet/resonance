import { SculptureView } from '@/components/sculpture-view';
import { findWork } from '@/lib/works';

export default function Entrance() {
  return <SculptureView work={findWork('undertow')!} entrance />;
}
