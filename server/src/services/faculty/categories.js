// What a faculty member reports each semester, and where it goes in NBA.
// Each kind of activity feeds one sub-criterion (code) and is filed in the evidence vault under its file (P.22–P.24).
// Fields: { key, label, type: 'text' | 'date' | 'int' | 'number', options, required }

const t = (key, label, extra = {}) => ({ key, label, type: 'text', ...extra });
const d = (key, label, extra = {}) => ({ key, label, type: 'date', ...extra });
const n = (key, label, extra = {}) => ({ key, label, type: 'number', ...extra });

export const CATEGORIES = [
  { key: 'membership', code: '6.1.1', fileNo: 'P.22', label: 'Membership in a professional society', hint: 'IEEE, CSI, ISTE, ACM … with your grade or position',
    fields: [t('society', 'Professional society / body', { required: true }), t('level', 'Level', { options: ['National', 'International'], required: true }), t('grade', 'Grade / position (e.g. Senior Member, Branch Counselor)'), t('validTill', 'Valid till (year)')] },
  { key: 'resource', code: '6.1.2.1', fileNo: 'P.22', label: 'Resource person in an STTP / FDP', hint: 'Talks or sessions you gave in faculty development programmes',
    fields: [t('program', 'Name of the STTP / FDP', { required: true }), d('date', 'Date', { required: true }), t('organiser', 'Organised by (institution)', { required: true }), t('location', 'Location (place)'), t('topic', 'Your topic / session')] },
  { key: 'fdp', code: '6.1.2.2', fileNo: 'P.22', label: 'Participation in an STTP / FDP', hint: 'Faculty development programmes you attended (NBA counts up to 5 per faculty in a year)',
    fields: [t('program', 'Name of the STTP / FDP', { required: true }), d('from', 'From', { required: true }), d('to', 'To'), n('days', 'Number of days', { required: true }), t('organiser', 'Organised by', { required: true }), t('own', 'Organised by our own institute?', { options: ['No', 'Yes'], required: true }), t('mode', 'Mode', { options: ['Offline', 'Online', 'Blended'] })] },
  { key: 'moocDev', code: '6.1.3', fileNo: 'P.22', label: 'MOOC / e-content developed', hint: 'SWAYAM / NPTEL courses or e-content you developed',
    fields: [t('course', 'Name of the course / e-content', { required: true }), t('kind', 'Kind', { options: ['SWAYAM / NPTEL MOOC', 'Other e-content'], required: true }), t('platform', 'Platform / link (SWAYAM, NPTEL, YouTube …)', { required: true }), t('role', 'Your role'), d('date', 'Date released')] },
  { key: 'mooc', code: '6.1.4', fileNo: 'P.22', label: 'MOOC certification (SWAYAM / NPTEL …)', hint: 'Online courses you completed with a certificate',
    fields: [t('course', 'Name of the course', { required: true }), t('offeredBy', 'Offered by (SWAYAM / NPTEL / …)', { required: true }), t('duration', 'Duration (weeks)'), t('grade', 'Grade / score'), d('date', 'Date of certificate', { required: true })] },
  { key: 'innovation', code: '6.1.6', fileNo: 'P.23', label: 'Support to students in innovative projects / events', hint: 'Mentoring students for hackathons, idea contests, project expos …',
    fields: [t('event', 'Name of the event / project', { required: true }), d('date', 'Date', { required: true }), t('place', 'Place of the event'), t('link', 'Website link'), t('students', 'Students supported'), t('outcome', 'Outcome (prize, selection …)')] },
  { key: 'internship', code: '6.1.7', fileNo: 'P.23', label: 'Faculty internship / industry training', hint: 'Internship, industry training or collaboration you did',
    fields: [t('title', 'Internship / training / collaboration', { required: true }), t('company', 'Company / organisation', { required: true }), d('from', 'From', { required: true }), d('to', 'To'), t('outcome', 'Outcome')] },
  { key: 'publication', code: '6.2.1', fileNo: 'P.24', label: 'Publication (journal, conference, book, chapter)', hint: 'Papers and books published this semester',
    fields: [t('title', 'Title', { required: true }), t('type', 'Type', { options: ['Journal', 'Conference', 'Book', 'Book chapter'], required: true }), t('venue', 'Journal / conference / publisher', { required: true }), t('indexing', 'Indexing', { options: ['SCI / SCIE', 'Scopus', 'Web of Science', 'UGC CARE', 'Other'] }), d('date', 'Date of publication', { required: true }), t('doi', 'DOI / link'), t('authors', 'Authors')] },
  { key: 'phd', code: '6.2.2', fileNo: 'P.24', label: 'Ph.D. guidance', hint: 'Ph.D. scholars you guide, or who were awarded',
    fields: [t('scholar', 'Name of the scholar', { required: true }), t('university', 'University', { required: true }), t('status', 'Status', { options: ['Registered', 'Ongoing', 'Thesis submitted', 'Awarded'], required: true }), d('date', 'Date (registration / award)')] },
  { key: 'development', code: '6.2.3', fileNo: 'P.24', label: 'Patent, product or working model', hint: 'Patents filed / published / granted, prototypes, products',
    fields: [t('title', 'Title', { required: true }), t('kind', 'Kind', { options: ['Patent filed', 'Patent published', 'Patent granted', 'Product / prototype', 'Working model', 'Software / copyright'], required: true }), t('number', 'Application / patent no.'), d('date', 'Date', { required: true }), t('inventors', 'Inventors')] },
  { key: 'project', code: '6.2.4', fileNo: 'P.24', label: 'Sponsored research project', hint: 'Projects funded by agencies (AICTE, DST, KSCSTE …)',
    fields: [t('title', 'Project title', { required: true }), t('agency', 'Funding agency', { required: true }), n('amount', 'Amount sanctioned (Rs.)', { required: true }), t('role', 'Your role', { options: ['PI', 'Co-PI'] }), d('date', 'Date sanctioned', { required: true }), t('duration', 'Duration')] },
  { key: 'consultancy', code: '6.2.5', fileNo: 'P.24', label: 'Consultancy work', hint: 'Consultancy for industry or other organisations',
    fields: [t('title', 'Title of the work', { required: true }), t('client', 'Client / organisation', { required: true }), n('amount', 'Amount received (Rs.)', { required: true }), d('date', 'Date', { required: true }), t('role', 'Your role', { options: ['PI', 'Co-PI'] })] },
  { key: 'seed', code: '6.2.6', fileNo: 'P.24', label: 'Seed money / internal research grant', hint: 'Grants from the institution for your research',
    fields: [t('title', 'Project title', { required: true }), n('amount', 'Amount (Rs.)', { required: true }), n('utilized', 'Amount utilised so far (Rs.)'), d('date', 'Date sanctioned', { required: true }), t('duration', 'Duration'), t('outcome', 'Outcome (paper, patent …)')] },
  { key: 'qualification', code: '5.2', fileNo: 'P.21', label: 'Higher qualification (Ph.D. / M.Tech awarded or registered)', hint: 'Also update your NBA profile',
    fields: [t('degree', 'Degree', { options: ['Ph.D.', 'M.Tech / M.E.', 'Other'], required: true }), t('status', 'Status', { options: ['Awarded', 'Registered', 'Thesis submitted'], required: true }), t('university', 'University', { required: true }), d('date', 'Date', { required: true }), t('area', 'Area / thesis title')] },
  { key: 'other', code: '', fileNo: '', label: 'Other achievement (award, recognition …)', hint: 'Anything else worth recording',
    fields: [t('title', 'What', { required: true }), d('date', 'Date'), t('details', 'Details')] }
];

export const categoryOf = (key) => CATEGORIES.find((c) => c.key === key) || null;

/** Check one activity's fields. Returns { data, errors }. */
export function cleanActivity(cat, raw = {}) {
  const data = {}; const errors = [];
  for (const f of cat.fields) {
    let x = raw[f.key];
    x = x === undefined || x === null ? '' : String(x).trim().slice(0, 600);
    if (!x) { if (f.required) errors.push(`${f.label} is needed.`); data[f.key] = ''; continue; }
    if (f.options && !f.options.includes(x)) { errors.push(`${f.label}: choose one of ${f.options.join(', ')}.`); continue; }
    if (f.type === 'number' && !Number.isFinite(Number(x))) { errors.push(`${f.label}: use a number.`); continue; }
    if (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(x)) { errors.push(`${f.label}: use a date.`); continue; }
    data[f.key] = f.type === 'number' ? Number(x) : x;
  }
  return { data, errors };
}

/** A one-line title of an activity, for lists and the evidence vault. */
export function activityTitle(cat, data) {
  const main = data[cat.fields[0].key] || cat.label;
  const extra = ['organiser', 'offeredBy', 'venue', 'company', 'agency', 'client', 'university', 'level'].map((k) => data[k]).find(Boolean);
  return `${main}${extra ? ` (${extra})` : ''}`.slice(0, 200);
}

/** Rules of a semester report. */
export const REPORT_TEXT = { open: 'Not submitted', submitted: 'Submitted', nothing: 'Nothing to report', verified: 'Verified', returned: 'Returned' };
export function reportAction(status, action, { remark = '', activities = 0, confirm = false } = {}) {
  const s = status || 'open';
  const locked = s === 'submitted' || s === 'nothing' || s === 'verified';
  switch (action) {
    case 'add': return locked ? { error: 'Your report is submitted. Ask the coordinator to return it if you need to add something.' } : { status: s };
    case 'submit':
      if (locked) return { error: 'Already submitted.' };
      if (!activities) return { error: 'Add at least one activity with its document, or confirm that you have nothing to report.' };
      return { status: 'submitted' };
    case 'nothing':
      if (locked) return { error: 'Already submitted.' };
      if (activities) return { error: 'You have added activities. Submit them instead, or remove them first.' };
      if (!confirm) return { error: 'Tick the box to confirm that you have nothing to report for this semester.' };
      return { status: 'nothing' };
    case 'verify': return s === 'submitted' || s === 'nothing' ? { status: 'verified' } : { error: 'Only a submitted report can be verified.' };
    case 'return':
      if (!locked) return { error: 'Only a submitted or verified report can be returned.' };
      if (String(remark).trim().split(/\s+/).filter(Boolean).length < 3) return { error: 'Write a remark (a few words) saying what to correct.' };
      return { status: 'returned' };
    default: return { error: 'Unknown action.' };
  }
}
