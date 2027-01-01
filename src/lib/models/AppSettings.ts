import { Schema, Document } from 'mongoose';
import { defineModel } from './registry';

export const APP_SETTINGS_ID = 'app';

export interface IAppSettings extends Omit<Document, '_id'> {
  _id: string;
  /** Global Jarvis paid provider; absent means free. Legacy: jarvisPaidGrok true → grok. */
  jarvisPaid?: 'grok' | 'claude';
  jarvisPaidGrok?: boolean;
  updatedAt?: Date;
}

const AppSettingsSchema = new Schema<IAppSettings>(
  {
    _id: { type: String, required: true },
    jarvisPaid: { type: String, enum: ['grok', 'claude'] },
    jarvisPaidGrok: { type: Boolean },
  },
  { timestamps: true, versionKey: false },
);

export const AppSettings = defineModel<IAppSettings>('AppSettings', AppSettingsSchema);