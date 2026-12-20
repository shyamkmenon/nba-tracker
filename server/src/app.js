import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { authenticate } from './middleware/auth.js';
import { notFound, errorHandler } from './middleware/common.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import nbaRoutes from './routes/nba.js';
import academicRoutes from './routes/academic.js';
import taskRoutes from './routes/tasks.js';
import evidenceRoutes from './routes/evidence.js';
import miscRoutes from './routes/misc.js';
import obeSetupRoutes from './routes/obe/setup.js';
import obeDepartmentRoutes from './routes/obe/department.js';
import obeCourseRoutes, { myCoursesRouter } from './routes/obe/course.js';
import obeAssessRoutes from './routes/obe/assess.js';
import obeRubricRoutes from './routes/obe/rubric.js';
import templateRoutes from './routes/templates.js';
import obeResultsRoutes from './routes/obe/results.js';
import { deptReviewRouter, offeringReviewRouter } from './routes/obe/review.js';
import nbaWorkRoutes from './routes/nbaWork.js';
import qarRoutes from './routes/qar.js';
import sarRoutes from './routes/sar.js';
import { DB_VERSION } from './services/migrate.js';
import { APP_VERSION } from './config/version.js';
import auditRoutes from './routes/audits.js';
import atrRoutes from './routes/atr.js';
import qarEvalRoutes from './routes/qarEval.js';
import nbaRecordRoutes from './routes/nbaRecords.js';
import nbaTeamRoutes from './routes/nbaTeams.js';
import yearStatementRoutes from './routes/yearStatements.js';
import facultyReportRoutes from './routes/facultyReports.js';
import obeNbaRoutes from './routes/obe/nba.js';
import cronRoutes from './routes/cron.js';
import courseBookRoutes from './routes/obe/courseBook.js';
import brandingRoutes from './routes/branding.js';

export function createApp() {
  const app = express();
  // On Cloud Run / Firebase Hosting the request passes through Google's proxies; this lets req.ip be the user's address.
  app.set('trust proxy', true);
  // no https upgrade: on a college network the app is often opened as http://<computer-ip>:5000
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }));
  app.use(cors({ origin: env.clientUrl, credentials: false }));
  app.use(express.json({ limit: '1mb' }));
  if (env.nodeEnv !== 'test') app.use(morgan('dev'));

  // API answers must never be stored by Firebase Hosting's cache (each user sees their own data).
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });

  app.get('/api/health', (_req, res) => res.json({ ok: true, app: APP_VERSION, db: DB_VERSION }));
  app.use('/api/auth', authRoutes);
  app.use('/api/cron', cronRoutes);   // daily reminders, started by Cloud Scheduler (needs CRON_SECRET)
  app.use('/api/branding', brandingRoutes);   // logos, favicon, sign-in texts: read by anyone, changed by the super admin

  // Everything below needs a signed-in user.
  app.use('/api', authenticate);
  app.use('/api/users', userRoutes);
  app.use('/api/templates', templateRoutes);                       // downloadable templates of every data upload
  app.use('/api', nbaRoutes);          // /criteria, /rubric, /evidence-files, /task-templates
  app.use('/api', academicRoutes);     // /programs, /academic-years, /semesters
  app.use('/api/tasks', taskRoutes);
  app.use('/api/evidence', evidenceRoutes);
  app.use('/api', miscRoutes);         // /notifications, /dashboard, /audit, /admin
  app.use('/api/obe/offerings/:oid', obeCourseRoutes);            // OBE, one course file
  app.use('/api/obe/offerings/:oid', obeAssessRoutes);            // … its tools, assessments and marks
  app.use('/api/obe/offerings/:oid', obeRubricRoutes);            // … rubric-marked experiments, internal marks sheet
  app.use('/api/obe/offerings/:oid', obeResultsRoutes);           // … results, survey, attainment, gaps
  app.use('/api/obe/offerings/:oid', courseBookRoutes);            // … the complete course file (PDF / Word) and its appendix
  app.use('/api/obe/offerings/:oid', offeringReviewRouter);       // … the admin's review
  app.use('/api/obe/departments/:deptId', deptReviewRouter);      // progress board, reports, overview
  app.use('/api/obe/my-courses', myCoursesRouter);
  app.use('/api/nba-teams', nbaTeamRoutes);
  app.use('/api/nba-records', nbaRecordRoutes);
  app.use('/api/qar-eval', qarEvalRoutes);
  app.use('/api/atr', atrRoutes);
  app.use('/api/audits', auditRoutes);                               // R6: audit schedule, overview, action control matrix                                    // R5: action taken report                           // R4: QAR evaluation (department / external)                     // R3: documents and records of each sub-criterion                         // R2: criterion teams and deadlines
  app.use('/api/nba-work', nbaWorkRoutes);
  app.use('/api/qar', qarRoutes);
  app.use('/api/sar', sarRoutes);
  app.use('/api/year-statements', yearStatementRoutes);                // statements of each academic year (R1)
  app.use('/api/faculty-reports', facultyReportRoutes);            // faculty semester reports (N4)                                 // semester QAR (N2)                        // NBA criterion workspaces (N1)
  app.use('/api/obe/nba', obeNbaRoutes);                          // OBE tables for the QAR / SAR, evidence
  app.use('/api/obe/departments/:deptId', obeDepartmentRoutes); // OBE, one department: faculty, streams, courses, offerings
  app.use('/api/obe', obeSetupRoutes); // OBE set-up: institution, rules, departments, outcomes, categories

  // One-app mode: after `npm run build` in client/, the server also serves the web pages (one port for all).
  const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'client', 'dist');
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
