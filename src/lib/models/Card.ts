import mongoose, { Schema, Document as MongooseDocument, Model } from 'mongoose';
import { defineModel } from './registry';
import type { CardField, CardType } from '@/lib/cardFields';

export interface ICard extends MongooseDocument {
  userId: mongoose.Types.ObjectId;
  projectId?: mongoose.Types.ObjectId | null;
  type: CardType;
  nickname: string;
  fields: CardField[];
  /** Behind the Private Safe. Only ever true on a personal record — see lib/privacy. */
  isPrivate?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const CardSchema = new Schema<ICard>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  projectId: { type: Schema.Types.ObjectId, ref: 'Project' },
  type: { type: String, required: true, enum: ['payment', 'aadhaar', 'pan', 'voter', 'dl', 'passport', 'custom'] },
  nickname: { type: String, required: true },
  fields: {
    type: [{
      _id: false,
      key: { type: String, required: true },
      label: { type: String, required: true },
      value: { type: String, required: true },
      secret: { type: Boolean, default: false },
    }],
    default: [],
  },
  // Private is personal-only: privacyOnWrite drops this the moment a projectId is set.
  isPrivate: { type: Boolean, default: false },
}, { timestamps: true });

CardSchema.index({ userId: 1, updatedAt: -1 });
CardSchema.index({ projectId: 1, updatedAt: -1 });
CardSchema.index({ userId: 1, isPrivate: 1, updatedAt: -1 });

export const Card: Model<ICard> = defineModel<ICard>('Card', CardSchema);
