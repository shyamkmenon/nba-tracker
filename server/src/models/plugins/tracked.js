// Mongoose plugin added to every main collection. It gives:
//  1. Soft delete: records are never removed, only marked isDeleted (NBA can ask for any year's data).
//  2. Audit log: every create / update / archive is written to the auditlogs collection.
import mongoose from 'mongoose';
import { currentUserId } from '../../utils/context.js';

export function tracked(schema, { name } = {}) {
  schema.add({
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  });

  // Hide deleted records unless the query asks for them: Model.find().setOptions({ withDeleted: true })
  const hideDeleted = function () {
    if (!this.getOptions().withDeleted && this.getFilter().isDeleted === undefined) {
      this.where({ isDeleted: { $ne: true } });
    }
  };
  ['find', 'findOne', 'countDocuments', 'findOneAndUpdate'].forEach((op) => schema.pre(op, hideDeleted));

  schema.methods.softDelete = function (userId = currentUserId()) {
    this.isDeleted = true;
    this.deletedAt = new Date();
    this.deletedBy = userId;
    return this.save();
  };

  schema.pre('save', function (next) {
    this.$locals.wasNew = this.isNew;
    this.$locals.changed = this.isNew ? [] : this.modifiedPaths().filter((p) => !p.includes('.'));
    next();
  });

  schema.post('save', async function (doc) {
    const changed = doc.$locals.changed || [];
    if (!doc.$locals.wasNew && changed.length === 0) return;
    let action = doc.$locals.wasNew ? 'create' : 'update';
    if (changed.includes('isDeleted') && doc.isDeleted) action = 'archive';
    try {
      await mongoose.model('AuditLog').create({
        collectionName: name || doc.constructor.modelName,
        docId: doc._id,
        action,
        user: currentUserId(),
        changes: changed
      });
    } catch (err) {
      console.error('[audit] could not write audit log:', err.message);
    }
  });
}
