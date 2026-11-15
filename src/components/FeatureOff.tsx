import Link from 'next/link';
import { FEATURE_META, type HideableFeature } from '@/lib/features';

/** Direct visit to a screen this person turned off. The records are still there. */
export default function FeatureOff({ feature }: { feature: HideableFeature }) {
  const { title } = FEATURE_META[feature];
  return (
    <div className="container" style={{ padding: '80px 16px', textAlign: 'center' }}>
      <h1 className="page-title">{title} is off</h1>
      <p className="page-subtitle" style={{ marginBottom: 24 }}>
        Nothing you already saved was deleted. Turn it back on and this screen comes back.
      </p>
      <Link href="/profile" className="btn-primary" style={{ display: 'inline-block', padding: '12px 32px', borderRadius: 14, fontWeight: 800 }}>
        Turn it on in Profile
      </Link>
    </div>
  );
}
