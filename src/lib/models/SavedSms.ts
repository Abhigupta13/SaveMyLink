import mongoose, { Schema, Document as MongooseDocument, Model } from 'mongoose';
import { defineModel } from './registry';

export type SmsConvertedKind = 'note' | 'task' | 'expense' | 'contact';

export interface ISavedSms extends MongooseDocument {
  userId: mongoose.Types.ObjectId;
  sourceKey: string;
  address: string;
  senderName: string;
  body: string;
  receivedAt: Date;
  isPrivate: boolean;
  convertedTo?: { kind: SmsConvertedKind; recordId: string };
  createdAt: Date;
  updatedAt: Date;
}

const ConvertedSchema = new Schema(
  {
    kind: { type: String, enum: ['note', 'task', 'expense', 'contact'], required: true },
    recordId: { type: String, required: true },
  },
  { _id: false },
);

const SavedSmsSchema = new Schema<ISavedSms>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  sourceKey: { type: String, required: true },
  address: { type: String, default: '' },
  senderName: { type: String, default: '' },
  body: { type: String, required: true },
  receivedAt: { type: Date, required: true },
  isPrivate: { type: Boolean, default: false },
  convertedTo: { type: ConvertedSchema, required: false },
}, { timestamps: true });

SavedSmsSchema.index({ userId: 1, sourceKey: 1 }, { unique: true });
SavedSmsSchema.index({ userId: 1, receivedAt: -1 });
SavedSmsSchema.index({ userId: 1, isPrivate: 1, receivedAt: -1 });

export const SavedSms: Model<ISavedSms> = defineModel<ISavedSms>('SavedSms', SavedSmsSchema);