import { Eye, EyeOff } from 'lucide-react';
import type { CardType } from '@/lib/cardFields';
import { maskedValue } from '@/lib/cardFields';
import {
  NETWORK_LABEL, bankLook, dobCaption, faceDigits, facePan, fieldValue, payKindLabel, payNetwork,
} from '@/lib/cardFace';
import {
  AshokaEmblem, MrzBand, PanHolo, TricolorBar, UidaiMark,
} from '@/components/GovCardArt';

type FaceField = { key: string; label?: string; value: string; secret?: boolean };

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
      <TricolorBar />
      <div className="cf-uid-body">
        <header className="cf-uid-head">
          <AshokaEmblem />
          <div className="cf-uid-gov">
            <div className="cf-hi">भारत सरकार</div>
            <div className="cf-en">Government of India</div>
          </div>
          <UidaiMark />
        </header>
        <div className="cf-primary">
          <div className="cf-gov-field">
            <span className="cf-gov-lbl">नाम / Name</span>
            <div className={`cf-uid-name${name ? '' : ' is-empty'}`}>{name || '—'}</div>
          </div>
          <div className="cf-gov-field cf-uid-no-block">
            <span className="cf-gov-lbl">आधार क्र. / Aadhaar No.</span>
            <div className="cf-num-row cf-uid-num-row">
              <div className="cf-uid-num">{faceDigits(number, revealed, 'unknown', 3) || '••••   ••••   ••••'}</div>
              {onToggleReveal && <EyeButton revealed={revealed} onToggle={onToggleReveal} />}
            </div>
          </div>
        </div>
        <div className="cf-facts">
          <div className="cf-uid-line">
            <span>{dob ? `${dobCaption(dob)} / जन्म तिथि` : 'DOB / जन्म तिथि'}</span>
            {dob || '—'}
          </div>
          {gender && (
            <div className="cf-uid-line"><span>Gender / लिंग</span>{gender.toUpperCase()}</div>
          )}
          {address && (
            <div className="cf-gov-field cf-fact-full">
              <span className="cf-gov-lbl">पता / Address</span>
              <div className="cf-uid-addr">{address}</div>
            </div>
          )}
        </div>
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
      <TricolorBar />
      <header className="cf-pan-head">
        <AshokaEmblem light />
        <div className="cf-pan-head-txt">
          <div className="cf-hi">आयकर विभाग</div>
          <div>INCOME TAX DEPARTMENT</div>
          <div className="cf-pan-sub">GOVT. OF INDIA</div>
        </div>
      </header>
      <PanHolo />
      <div className="cf-pan-body">
        <div className="cf-pan-main">
          <div className="cf-k">Permanent Account Number Card</div>
          <div className="cf-primary">
            <div className="cf-num-row">
              <div className="cf-pan-num">{facePan(number, revealed) || '••••• ••••'}</div>
              {onToggleReveal && <EyeButton revealed={revealed} onToggle={onToggleReveal} />}
            </div>
          </div>
          <div className="cf-facts cf-pan-meta">
            <div><span>Name</span><b className={name ? '' : 'is-empty'}>{name || '—'}</b></div>
            <div><span>{dob ? dobCaption(dob) : 'DOB'}</span><b>{dob || '—'}</b></div>
          </div>
        </div>
      </div>
    </article>
  );
}

function DlFace({
  fields, revealed, onToggleReveal,
}: {
  fields: FaceField[];
  revealed: boolean;
  onToggleReveal?: () => void;
}) {
  const name = fieldValue(fields, 'name');
  const relation = fieldValue(fields, 'relation');
  const number = fieldValue(fields, 'number');
  const dob = fieldValue(fields, 'dob');
  const bloodGroup = fieldValue(fields, 'bloodGroup');
  const issueDate = fieldValue(fields, 'issueDate');
  const validTill = fieldValue(fields, 'validTill');
  const address = fieldValue(fields, 'address');
  return (
    <article className="cf cf-dl" data-face="dl">
      <TricolorBar />
      <header className="cf-dl-head">
        <AshokaEmblem light />
        <div className="cf-dl-head-txt">
          <div className="cf-hi">भारत सरकार</div>
          <div>UNION OF INDIA</div>
          <div className="cf-dl-kind">Indian Union Driving Licence</div>
        </div>
      </header>
      <div className="cf-dl-body">
        <div className="cf-primary">
          <div className={`cf-uid-name cf-dl-name${name ? '' : ' is-empty'}`}>{name || '—'}</div>
          <div className="cf-num-row cf-dl-lic-row">
            <div className="cf-dl-lic">
              <span className="cf-gov-lbl">Licence No.</span>
              <span className="cf-dl-num">{facePan(number, revealed) || '•••• ••••'}</span>
            </div>
            {onToggleReveal && <EyeButton revealed={revealed} onToggle={onToggleReveal} />}
          </div>
        </div>
        <div className="cf-facts">
          {relation && (
            <div className="cf-uid-line cf-dl-rel cf-fact-full">
              <span>S/D/W</span>
              <span className="cf-dl-rel-val">{relation}</span>
            </div>
          )}
          <div className="cf-dl-meta">
            <div className="cf-uid-line cf-dl-meta-item"><span>{dob ? dobCaption(dob) : 'DOB'}</span>{dob || '—'}</div>
            {bloodGroup && (
              <div className="cf-uid-line cf-dl-meta-item"><span>Blood</span>{bloodGroup.toUpperCase()}</div>
            )}
            {issueDate && (
              <div className="cf-uid-line cf-dl-meta-item"><span>Issue</span>{issueDate}</div>
            )}
            {validTill && (
              <div className="cf-uid-line cf-dl-meta-item"><span>Valid</span>{validTill}</div>
            )}
          </div>
          {address && (
            <div className="cf-gov-field cf-dl-addr cf-fact-full">
              <span className="cf-gov-lbl">Address</span>
              <div className="cf-uid-addr cf-dl-addr-txt">{address}</div>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

function PassportFace({
  fields, revealed, onToggleReveal,
}: {
  fields: FaceField[];
  revealed: boolean;
  onToggleReveal?: () => void;
}) {
  const name = fieldValue(fields, 'name');
  const number = fieldValue(fields, 'number');
  const dob = fieldValue(fields, 'dob');
  const expiry = fieldValue(fields, 'expiry');
  const placeOfIssue = fieldValue(fields, 'placeOfIssue');
  return (
    <article className="cf cf-passport" data-face="passport">
      <div className="cf-passport-page">
        <header className="cf-passport-head">
          <AshokaEmblem light />
          <div className="cf-passport-head-txt">
            <div className="cf-hi">भारत गणराज्य</div>
            <div>REPUBLIC OF INDIA</div>
            <div className="cf-passport-sub">Type P · Country Code IND</div>
          </div>
        </header>
        <div className="cf-passport-body">
          <div className="cf-primary">
            <div className={`cf-uid-name${name ? '' : ' is-empty'}`}>{name || '—'}</div>
            <div className="cf-num-row cf-passport-pno">
              <b className="cf-passport-num">{facePan(number, revealed) || '•••• ••••'}</b>
              {onToggleReveal && <EyeButton revealed={revealed} onToggle={onToggleReveal} />}
            </div>
          </div>
          <div className="cf-facts cf-passport-fields">
            <div className="cf-passport-row cf-passport-row-detail">
              <span>Surname</span>
              <b className={name ? '' : 'is-empty'}>{name ? name.split(/\s+/).slice(-1)[0] : '—'}</b>
            </div>
            <div className="cf-passport-row cf-passport-row-detail">
              <span>Given name(s)</span>
              <b className={name ? '' : 'is-empty'}>{name ? name.split(/\s+/).slice(0, -1).join(' ') || name : '—'}</b>
            </div>
            <div className="cf-passport-row">
              <span>{dob ? dobCaption(dob) : 'Date of birth'}</span>
              <b>{dob || '—'}</b>
            </div>
            {placeOfIssue && (
              <div className="cf-passport-row">
                <span>Place of issue</span>
                <b>{placeOfIssue}</b>
              </div>
            )}
            {expiry && (
              <div className="cf-passport-row">
                <span>Date of expiry</span>
                <b>{expiry}</b>
              </div>
            )}
            <div className="cf-passport-row cf-passport-pno cf-passport-pno-detail">
              <span>Passport No.</span>
              <div className="cf-num-row">
                <b className="cf-passport-num">{facePan(number, revealed) || '•••• ••••'}</b>
                {onToggleReveal && <EyeButton revealed={revealed} onToggle={onToggleReveal} />}
              </div>
            </div>
          </div>
        </div>
        <MrzBand />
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
      <TricolorBar />
      <header className="cf-voter-head">
        <AshokaEmblem light />
        <div className="cf-voter-head-txt">
          <div>भारत निर्वाचन आयोग</div>
          <div>ELECTION COMMISSION OF INDIA</div>
        </div>
      </header>
      <div className="cf-voter-body">
        <div className="cf-voter-kind">Elector&apos;s Photo Identity Card</div>
        <div className="cf-primary">
          <div className="cf-gov-field">
            <span className="cf-gov-lbl">Elector&apos;s name</span>
            <div className={`cf-uid-name${name ? '' : ' is-empty'}`}>{name || '—'}</div>
          </div>
          <div className="cf-gov-field">
            <span className="cf-gov-lbl">EPIC No.</span>
            <div className="cf-num-row">
              <div className="cf-voter-epic">{shown || '•••• ••••'}</div>
              {onToggleReveal && <EyeButton revealed={revealed} onToggle={onToggleReveal} />}
            </div>
          </div>
        </div>
        <div className="cf-facts">
          <div className="cf-uid-line"><span>{dob ? dobCaption(dob) : 'DOB'}</span>{dob || '—'}</div>
          {address && (
            <div className="cf-gov-field cf-fact-full">
              <span className="cf-gov-lbl">Address</span>
              <div className="cf-uid-addr">{address}</div>
            </div>
          )}
        </div>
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
      <div className="cf-bank cf-custom-band">{nickname || 'Card'}</div>
      <div className="cf-facts cf-custom-rows">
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
  if (type === 'dl') return <DlFace fields={fields} revealed={revealed} onToggleReveal={onToggleReveal} />;
  if (type === 'passport') return <PassportFace fields={fields} revealed={revealed} onToggleReveal={onToggleReveal} />;
  return <CustomFace nickname={nickname} fields={fields} revealed={revealed} open={open} />;
}
