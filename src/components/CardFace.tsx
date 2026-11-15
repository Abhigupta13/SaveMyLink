import { Eye, EyeOff } from 'lucide-react';
import type { CardType } from '@/lib/cardFields';
import { maskedValue } from '@/lib/cardFields';
import {
  NETWORK_LABEL, bankLook, dobCaption, faceDigits, facePan, fieldValue, payKindLabel, payNetwork,
} from '@/lib/cardFace';

type FaceField = { key: string; label?: string; value: string; secret?: boolean };

function Chakra() {
  const spokes = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2;
    return {
      x1: 16 + Math.cos(a) * 3.4,
      y1: 16 + Math.sin(a) * 3.4,
      x2: 16 + Math.cos(a) * 13.4,
      y2: 16 + Math.sin(a) * 13.4,
    };
  });
  return (
    <svg className="cf-chakra" viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="14.2" fill="none" stroke="#0a3d91" strokeWidth="1.3" />
      <circle cx="16" cy="16" r="2.1" fill="#0a3d91" />
      {spokes.map((s, i) => (
        <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke="#0a3d91" strokeWidth="0.7" />
      ))}
    </svg>
  );
}

function Silhouette() {
  return (
    <svg viewBox="0 0 48 64" aria-hidden="true" className="cf-silhouette">
      <circle cx="24" cy="18" r="10" fill="#b7b1a4" />
      <path d="M8 58c2-14 10-20 16-20s14 6 16 20" fill="#b7b1a4" />
    </svg>
  );
}

function Chip() {
  return (
    <svg className="cf-chip" viewBox="0 0 46 34" aria-hidden="true">
      <rect x="1" y="1" width="44" height="32" rx="6" fill="#f0d48a" stroke="#a6853f" strokeWidth="1.2" />
      <rect x="17" y="1" width="12" height="32" fill="none" stroke="#a6853f" strokeWidth="1" />
      <path d="M1 11.5h17M28 11.5h17M1 22.5h17M28 22.5h17" stroke="#a6853f" strokeWidth="1" />
    </svg>
  );
}

function Contactless() {
  return (
    <svg className="cf-wave" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8.5 7.5a6 6 0 0 1 0 9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M12 5.2a9.2 9.2 0 0 1 0 13.6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M15.4 3a12.2 12.2 0 0 1 0 18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function NetworkMark({ network }: { network: ReturnType<typeof payNetwork> }) {
  if (network === 'mastercard') {
    return (
      <span className="cf-mc" aria-label="Mastercard">
        <i /><i />
      </span>
    );
  }
  const label = NETWORK_LABEL[network];
  if (!label) return null;
  return <span className={`cf-brand-net cf-net-${network}`}>{label}</span>;
}

function EyeButton({ revealed, onToggle, what = 'number' }: { revealed: boolean; onToggle: () => void; what?: string }) {
  return (
    <button type="button" className="cf-eye" onClick={onToggle} aria-label={revealed ? `Hide ${what}` : `Show ${what}`}>
      {revealed ? <EyeOff size={15} /> : <Eye size={15} />}
    </button>
  );
}

function PaymentFace({
  nickname, fields, revealed, onToggleReveal,
}: {
  nickname: string;
  fields: FaceField[];
  revealed: boolean;
  onToggleReveal?: () => void;
}) {
  const number = fieldValue(fields, 'number');
  const network = payNetwork(number);
  const look = bankLook(fieldValue(fields, 'bank'), nickname, network);
  const kind = payKindLabel(fieldValue(fields, 'kind'));
  const holder = fieldValue(fields, 'holder');
  const expiry = fieldValue(fields, 'expiry');
  const cvv = fieldValue(fields, 'cvv').replace(/\D/g, '');
  return (
    <article
      className="cf cf-pay"
      data-face="payment"
      data-bank={look.key}
      data-network={network}
      style={{
        ['--cf-from' as string]: look.from,
        ['--cf-via' as string]: look.via,
        ['--cf-to' as string]: look.to,
        ['--cf-glow' as string]: look.glow,
      }}
    >
      <div className="cf-pay-top">
        <div className="cf-pay-bank">
          <div className="cf-bank">{look.label}</div>
          {(kind || look.detail) && <div className="cf-detail">{[kind, look.detail].filter(Boolean).join(' · ')}</div>}
        </div>
        <NetworkMark network={network} />
      </div>
      <div className="cf-chip-row">
        <Chip />
        <Contactless />
      </div>
      <div className="cf-num-row">
        <div className="cf-num">{faceDigits(number, revealed, network) || '••••   ••••   ••••   ••••'}</div>
        <div className="cf-cvv-block">
          <div className="cf-k">CVV</div>
          <div className={`cf-num cf-cvv${cvv ? '' : ' is-empty'}`}>{cvv ? (revealed ? cvv : '•'.repeat(cvv.length)) : '•••'}</div>
        </div>
        {onToggleReveal && <EyeButton revealed={revealed} onToggle={onToggleReveal} what="number and CVV" />}
      </div>
      <div className="cf-pay-bot">
        <div>
          <div className="cf-k">Card holder</div>
          <div className={`cf-holder${holder ? '' : ' is-empty'}`}>{holder ? holder.toUpperCase() : 'YOUR NAME'}</div>
        </div>
        <div>
          <div className="cf-k">Valid thru</div>
          <div className={`cf-exp${expiry ? '' : ' is-empty'}`}>{expiry || 'MM/YY'}</div>
        </div>
      </div>
    </article>
  );
}

function AadhaarFace({
  fields, revealed, onToggleReveal,
}: {
  fields: FaceField[];
  revealed: boolean;
  onToggleReveal?: () => void;
}) {
  const name = fieldValue(fields, 'name');
  const number = fieldValue(fields, 'number');
  const dob = fieldValue(fields, 'dob');
  const gender = fieldValue(fields, 'gender');
  const address = fieldValue(fields, 'address');
  return (
    <article className="cf cf-uid" data-face="aadhaar">
      <div className="cf-tri" aria-hidden="true"><i /><i /><i /></div>
      <div className="cf-uid-body">
        <header className="cf-uid-head">
          <Chakra />
          <div className="cf-uid-gov">
            <div className="cf-hi">भारत सरकार</div>
            <div className="cf-en">Government of India</div>
          </div>
          <div className="cf-uid-mark">
            <b>आधार</b>
            <span>Aadhaar</span>
          </div>
        </header>
        <div className="cf-uid-mid">
          <div className="cf-photo"><Silhouette /></div>
          <div className="cf-uid-who">
            <div className={`cf-uid-name${name ? '' : ' is-empty'}`}>{name || 'Name'}</div>
            <div className="cf-uid-line"><span>{dob ? dobCaption(dob) : 'DOB'}</span>{dob || '—'}</div>
            {gender && <div className="cf-uid-line"><span>Gender</span>{gender.toUpperCase()}</div>}
          </div>
        </div>
        <div className="cf-num-row cf-uid-num-row">
          <div className="cf-uid-num">{faceDigits(number, revealed, 'unknown', 3) || '••••   ••••   ••••'}</div>
          {onToggleReveal && <EyeButton revealed={revealed} onToggle={onToggleReveal} />}
        </div>
        {address && <div className="cf-uid-addr">{address}</div>}
        <div className="cf-slogan">मेरा आधार, मेरी पहचान</div>
      </div>
    </article>
  );
}

function PanFace({
  fields, revealed, onToggleReveal,
}: {
  fields: FaceField[];
  revealed: boolean;
  onToggleReveal?: () => void;
}) {
  const name = fieldValue(fields, 'name');
  const number = fieldValue(fields, 'number');
  const dob = fieldValue(fields, 'dob');
  return (
    <article className="cf cf-pan" data-face="pan">
      <header className="cf-pan-head">
        <div className="cf-hi">आयकर विभाग</div>
        <div>INCOME TAX DEPARTMENT</div>
        <div className="cf-pan-sub">GOVT. OF INDIA</div>
      </header>
      <div className="cf-pan-body">
        <div className="cf-k">Permanent Account Number</div>
        <div className="cf-num-row">
          <div className="cf-pan-num">{facePan(number, revealed) || '••••• ••••'}</div>
          {onToggleReveal && <EyeButton revealed={revealed} onToggle={onToggleReveal} />}
        </div>
        <div className="cf-pan-meta">
          <div><span>Name</span><b className={name ? '' : 'is-empty'}>{name || '—'}</b></div>
          <div><span>{dob ? dobCaption(dob) : 'DOB'}</span><b>{dob || '—'}</b></div>
        </div>
      </div>
    </article>
  );
}

function VoterFace({
  fields, revealed, onToggleReveal,
}: {
  fields: FaceField[];
  revealed: boolean;
  onToggleReveal?: () => void;
}) {
  const name = fieldValue(fields, 'name');
  const epic = fieldValue(fields, 'epic');
  const dob = fieldValue(fields, 'dob');
  const address = fieldValue(fields, 'address');
  const shown = !epic ? (revealed ? '' : '•••• ••••') : (revealed || epic.length <= 4 ? epic : `${'•'.repeat(Math.min(epic.length - 4, 6))} ${epic.slice(-4)}`);
  return (
    <article className="cf cf-voter" data-face="voter">
      <header className="cf-voter-head">
        <div>भारत निर्वाचन आयोग</div>
        <div>ELECTION COMMISSION OF INDIA</div>
      </header>
      <div className="cf-voter-body">
        <div className="cf-voter-kind">Elector Photo Identity Card</div>
        <div className="cf-uid-mid">
          <div className="cf-photo"><Silhouette /></div>
          <div className="cf-uid-who">
            <div className={`cf-uid-name${name ? '' : ' is-empty'}`}>{name || 'Name'}</div>
            <div className="cf-uid-line"><span>{dob ? dobCaption(dob) : 'DOB'}</span>{dob || '—'}</div>
          </div>
        </div>
        <div className="cf-num-row">
          <div>
            <div className="cf-k">EPIC</div>
            <div className="cf-voter-epic">{shown || '•••• ••••'}</div>
          </div>
          {onToggleReveal && <EyeButton revealed={revealed} onToggle={onToggleReveal} />}
        </div>
        {address && <div className="cf-uid-addr">{address}</div>}
      </div>
    </article>
  );
}

function CustomFace({
  nickname, fields, revealed, open,
}: {
  nickname: string;
  fields: FaceField[];
  revealed: boolean;
  open?: Record<string, boolean>;
}) {
  const rows = fields.filter(f => f.label || f.value).slice(0, 4);
  return (
    <article className="cf cf-custom" data-face="custom">
      <div className="cf-bank">{nickname || 'Card'}</div>
      <div className="cf-custom-rows">
        {rows.length === 0 && <div className="cf-detail">Add a field</div>}
        {rows.map(f => {
          const visible = !f.secret || revealed || !!open?.[f.key];
          return (
            <div key={f.key} className="cf-custom-line">
              <span>{f.label || 'Field'}</span>
              <b>{visible ? (f.value || '—') : maskedValue(f.value)}</b>
            </div>
          );
        })}
      </div>
    </article>
  );
}

export default function CardFace({
  type,
  nickname,
  fields,
  revealed = false,
  open,
  onToggleReveal,
}: {
  type: CardType;
  nickname: string;
  fields: FaceField[];
  revealed?: boolean;
  /** Per-field reveal for a custom card, matching the eye on each row. */
  open?: Record<string, boolean>;
  onToggleReveal?: () => void;
}) {
  if (type === 'payment') return <PaymentFace nickname={nickname} fields={fields} revealed={revealed} onToggleReveal={onToggleReveal} />;
  if (type === 'aadhaar') return <AadhaarFace fields={fields} revealed={revealed} onToggleReveal={onToggleReveal} />;
  if (type === 'pan') return <PanFace fields={fields} revealed={revealed} onToggleReveal={onToggleReveal} />;
  if (type === 'voter') return <VoterFace fields={fields} revealed={revealed} onToggleReveal={onToggleReveal} />;
  return <CustomFace nickname={nickname} fields={fields} revealed={revealed} open={open} />;
}
