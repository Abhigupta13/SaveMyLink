import FeatureOff from '@/components/FeatureOff';
import { getHiddenFeatures } from '@/actions/features';
import JourneyClient from './JourneyClient';

export default async function JourneyPage() {
  const hidden = await getHiddenFeatures();
  if (hidden.includes('journey')) return <FeatureOff feature="journey" />;
  return <JourneyClient />;
}