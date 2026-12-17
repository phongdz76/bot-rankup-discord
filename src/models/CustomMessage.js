import mongoose from 'mongoose';

const embedFieldSchema = new mongoose.Schema({
  name: { type: String, required: true, maxlength: 256 },
  value: { type: String, required: true, maxlength: 1024 },
  inline: { type: Boolean, default: false },
}, { _id: false });

const customMessageSchema = new mongoose.Schema({
  guildId: { type: String, required: true, index: true },
  name: { type: String, required: true, maxlength: 100 },
  content: { type: String, default: '', maxlength: 2000 },
  useEmbed: { type: Boolean, default: true },
  embed: {
    title: { type: String, default: '', maxlength: 256 },
    description: { type: String, default: '', maxlength: 4000 },
    color: { type: String, default: '#b31e1e', maxlength: 7 },
    imageUrl: { type: String, default: '', maxlength: 500 },
    thumbnailUrl: { type: String, default: '', maxlength: 500 },
    footerText: { type: String, default: '', maxlength: 200 },
    fields: { type: [embedFieldSchema], default: [] },
  },
  lastChannelId: { type: String, default: null },
  lastMessageId: { type: String, default: null },
}, { timestamps: true });

export const CustomMessage = mongoose.model('CustomMessage', customMessageSchema);
