const mongoose = require('mongoose');
const { CATEGORIES } = require('../utils/constants');

const { Schema } = mongoose;

const jsonOpts = {
  virtuals: false,
  versionKey: false,
  transform(doc, ret) {
    ret.id = String(ret._id);
    delete ret._id;
    return ret;
  },
};

/* ------------------------------ User ------------------------------ */
const userSchema = new Schema(
  {
    uid: { type: String, required: true, unique: true },
    email: { type: String, lowercase: true, trim: true, index: true },
    emailVerified: { type: Boolean, default: false },
    name: { type: String, trim: true, default: '' },
    photoURL: { type: String, default: '' },
  },
  { timestamps: true, toJSON: jsonOpts }
);

/* ----------------------------- Company ---------------------------- */
const companySchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    logoUrl: { type: String, default: '' },
    themeColor: { type: String, default: '#1d6ff2' },
    assetPrefix: { type: String, default: 'AST', trim: true, maxlength: 30 },
    assetSeq: { type: Number, default: 0 },
    // customisable drop-down lists for the asset form (null = built-in defaults)
    options: { type: Object, default: null },
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, toJSON: jsonOpts }
);

/* ------------------------------ Member ---------------------------- */
const memberSchema = new Schema(
  {
    company: { type: Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, default: '' },
    role: { type: String, enum: ['admin', 'manager', 'editor', 'viewer', 'custom'], default: 'viewer' },
    permissions: { type: [String], default: ['view'] },
    status: { type: String, enum: ['active', 'invited'], default: 'invited' },
    invitedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, toJSON: jsonOpts }
);
memberSchema.index({ company: 1, email: 1 }, { unique: true });

/* ------------------------------ Asset ----------------------------- */
const str = { type: String, trim: true, default: '' };

const assetSchema = new Schema(
  {
    company: { type: Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    category: { type: String, enum: CATEGORIES, default: 'Laptop' },
    assetId: { type: String, required: true, trim: true },
    brand: str,
    model: str,
    processor: str,
    ram: str,
    storageSSD: str,
    storageHDD: str,
    os: str,
    serialNo: str,
    accessories: { type: [new Schema({ type: { type: String, trim: true }, detail: { type: String, trim: true, default: '' } }, { _id: false })], default: [] },
    purchaseDate: { type: Date, default: null },
    assignedTo: str,
    empId: str,
    department: str,
    location: str,
    status: { type: String, trim: true, default: 'Active' },
    remarks: str,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, toJSON: jsonOpts }
);
assetSchema.index({ company: 1, assetId: 1 }, { unique: true });
assetSchema.index({ company: 1, category: 1, status: 1 });

const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);

module.exports = {
  User: model('User', userSchema),
  Company: model('Company', companySchema),
  Member: model('Member', memberSchema),
  Asset: model('Asset', assetSchema),
};
