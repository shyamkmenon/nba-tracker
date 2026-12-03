// Steps that come in the next parts of the conversion (documents O5, assessments O6, results and attainment O7).
import { useCourse } from './CourseShell.jsx';

const WHEN = { docs: 'O5 (course documents)', tools: 'O6 (tools and assessments)', assess: 'O6 (tools and assessments)', results: 'O7 (results and attainment)', attainment: 'O7 (results and attainment)', gaps: 'O7 (results and attainment)' };

export default function Later({ page }) {
  useCourse();
  return <div className="notice info">This step is being moved from the PHP module and comes with step {WHEN[page]}.</div>;
}
