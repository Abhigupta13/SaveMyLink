import MomClient from './momClient';
import FeatureOff from '@/components/FeatureOff';
import { getHiddenFeatures } from '@/actions/features';

export default async function MomPage() {
  const hidden = await getHiddenFeatures();
  if (hidden.includes('mom')) return <FeatureOff feature="mom" />;
  return <MomClient />;
}
