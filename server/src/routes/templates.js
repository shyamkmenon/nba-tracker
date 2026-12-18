// Downloadable templates for every data upload (mounted at /api/templates, signed-in users).
// Each CSV has the heading row the importer reads, then note rows starting with "# " (examples, the codes allowed),
// which every importer skips (services/obe/sheetFiles.js), so a filled template can be uploaded as it is.
import fs from 'node:fs';
import { Router } from 'express';
import { CourseCategory, CourseType, Stream } from '../models/index.js';
import { asyncHandler, httpError } from '../middleware/common.js';
import { csvLine } from '../services/obe/assessments.js';
import { DEFAULT_MASTER } from '../services/nbaMaster.js';
import { LIST_COLUMNS } from '../services/obe/roster.js';

const router = Router();
const note = (text) => csvLine([`# ${text}`]);
const example = (cells) => note(`Example: ${cells.join(', ')}`);
const coCount = (q) => Math.max(1, Math.min(6, Math.trunc(Number(q.cos)) || 5));

const TEMPLATES = {
  faculty: {
    file: 'faculty_template.csv',
    build: async () => csvLine(['name', 'email', 'designation'])
      + example(['Dr. Anil Antony', 'anil.antony@college.ac.in', 'Associate Professor'])
      + example(['Ms. Priya Thomas', 'priya.thomas@college.ac.in', 'Assistant Professor'])
      + note('designation: Professor, Associate Professor, Assistant Professor, Professor of Practice or Other (Asst. Prof. etc. are understood)')
      + note('New people get a temporary password, shown once after the import. Rows starting with # are ignored.')
  },
  students: {
    file: 'students_list_template.csv',
    build: async () => csvLine(LIST_COLUMNS)
      + example(['1', '1', '12345', '24CS001', 'Aby Joseph', '2024-2028', 'A', 'Regular', 'aby@example.com', '9876543210'])
      + example(['2', '2', '12346', '24CS002', 'Anna Mary', '2024-2028', 'A', 'Regular', '', ''])
      + example(['61', '61', '13001', 'L24CS061', 'Rahul K', '2024-2028', 'A', 'Lateral', '', ''])
      + note('Required: Register No and Name. Batch = the years of the B.Tech (2024-2028; 2024 alone also works) - or choose the batch on the page before uploading.')
      + note('Division: A, B, C … (CSE A or S3 CSE-B also work). Entry: Regular or Lateral (lateral entry students join in S3 but belong to the same batch).')
      + note('Roll No orders the class lists and the files the faculty download. Sl. No is not read. Columns may be in any order; Email and Phone may be empty.')
      + note('Uploading again updates the students already in the list (by Register No); empty cells do not erase what is there.')
  },
  courses: {
    file: 'courses_template.csv',
    build: async (req) => {
      const [cats, types, streams] = await Promise.all([
        CourseCategory.find({ isActive: true }).sort({ code: 1 }).lean(),
        CourseType.find({ isActive: true }).sort({ sortOrder: 1, code: 1 }).lean(),
        req.query.dept ? Stream.find({ department: req.query.dept, isActive: true }).sort({ code: 1 }).lean().catch(() => []) : []
      ]);
      return csvLine(['code', 'name', 'category_code', 'semester', 'type_code', 'L', 'T', 'P', 'R', 'credits', 'hours_per_week', 'cia', 'ese', 'scheme', 'stream_code'])
        + example(['24CST302', 'Theory of Computation', 'THEORY', '3', 'PCC', '3', '1', '0', '0', '4', '4', '40', '60', '2024 Scheme', ''])
        + example(['24CSR304', 'Object Oriented Programming', 'PBL', '3', 'PCC-PBL', '3', '0', '0', '1', '4', '4', '50', '50', '2024 Scheme', ''])
        + example(['24CSL306', 'Data Structure Lab', 'LAB', '3', 'PCL', '0', '0', '3', '0', '2', '3', '50', '50', '2024 Scheme', ''])
        + note(`category_code (required): ${cats.map((c) => `${c.code} = ${c.name}`).join('; ')}`)
        + note(`type_code (optional): ${types.map((t) => t.code).join(', ') || 'none defined yet'}`)
        + note(`stream_code (optional): ${streams.map((s) => s.code).join(', ') || 'leave empty'}`)
        + note('Leave a number empty if you do not know it; hours_per_week is L+T+P+R when empty. A course already in the scheme is skipped.');
    }
  },
  'lms-marks': {
    file: 'question_marks_template.csv',
    build: async (req) => {
      const n = coCount(req.query);
      const qs = [['Q1', 1, 3], ['Q2', Math.min(2, n), 3], ['Q3a', Math.min(3, n), 4], ['Q3b', Math.min(3, n), 3], ['Q4', Math.min(4, n), 7], ['Q5', Math.min(5, n), 7]];
      return csvLine(['Register No', 'Student Name', ...qs.map(([q, c, m]) => `${q} (CO${c}) [${m}]`)])
        + example(['24CS001', 'Student One', '3', '2', '4', '2', '6', ''])
        + note('Each question heading carries the question number, its CO and the maximum mark: "Q3a (CO3) [4]". The LMS heading "1. (3.00) CO1" also works.')
        + note('Leave a cell empty for a question the student did not answer. For choice questions (Q4 or Q5) keep both columns; the app asks which are alternatives.')
        + note('Best: in an assessment, set up the questions and press "Download blank CSV" there; it carries your own questions and the class list.');
    }
  },
  'university-grade': {
    file: 'university_grades_template.csv',
    build: async () => csvLine(['Register No', 'Student Name', 'Grade'])
      + example(['24CS001', 'Student One', 'A+']) + example(['24CS002', 'Student Two', 'B'])
      + note('Grades: O, A+, A, B+, B, C, P, F, FE, Ab. The result sheet of the exam cell can also be uploaded as it is: with one column per course, the column of this course is chosen.')
  },
  'university-mark': {
    file: 'university_marks_template.csv',
    build: async () => csvLine(['Register No', 'Student Name', 'Mark'])
      + example(['24CS001', 'Student One', '42']) + example(['24CS002', 'Student Two', 'AB'])
      + note('Mark: the end-semester (external) mark; AB for absent. The maximum mark is entered on the results page.')
  },
  survey: {
    file: 'exit_survey_template.csv',
    build: async (req) => {
      const n = coCount(req.query);
      return csvLine(['Timestamp', 'Register No', 'Student Name', ...Array.from({ length: n }, (_, i) => `CO${i + 1}: How well can you … (statement of CO${i + 1})`)])
        + example(['2026-11-20 10:15', '24CS001', 'Student One', ...Array.from({ length: n }, (_, i) => ['5', '4', 'Agree', '3', 'Strongly agree', '4'][i])])
        + note('One column per CO with "CO1", "CO2" … in the heading. Ratings 1–5, or words: Strongly disagree, Disagree, Neutral, Agree, Strongly agree.')
        + note('A Google Forms "Download responses" file works as it is if each question heading starts with its CO.');
    }
  }
};

router.get('/:key', asyncHandler(async (req, res) => {
  if (req.params.key === 'nba-master') {
    if (!fs.existsSync(DEFAULT_MASTER)) throw httpError(404, 'The master workbook is not on the server.');
    return res.download(DEFAULT_MASTER, 'NBA_Tier1_Master.xlsx');
  }
  const t = TEMPLATES[req.params.key];
  if (!t) throw httpError(404, 'No such template.');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${t.file}"`);
  res.send(`﻿${await t.build(req)}`);
}));

export default router;
