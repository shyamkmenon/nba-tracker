import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Branding from './pages/Branding.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Tasks from './pages/Tasks.jsx';
import Criteria from './pages/Criteria.jsx';
import Evidence from './pages/Evidence.jsx';
import Settings from './pages/Settings.jsx';
import Users from './pages/Users.jsx';
import Institution from './pages/obe/Institution.jsx';
import Departments from './pages/obe/Departments.jsx';
import Outcomes from './pages/obe/Outcomes.jsx';
import MyDepartment from './pages/obe/MyDepartment.jsx';
import Categories from './pages/obe/Categories.jsx';
import Years from './pages/obe/Years.jsx';
import Faculty from './pages/obe/Faculty.jsx';
import Students from './pages/obe/Students.jsx';
import Streams from './pages/obe/Streams.jsx';
import CourseTypes from './pages/obe/CourseTypes.jsx';
import Courses from './pages/obe/Courses.jsx';
import Offerings from './pages/obe/Offerings.jsx';
import ChangePassword from './pages/ChangePassword.jsx';
import MyCourses from './pages/obe/MyCourses.jsx';
import ObeProgress from './pages/obe/Progress.jsx';
import ObeReview from './pages/obe/Review.jsx';
import ObeReports from './pages/obe/Reports.jsx';
import NbaTables from './pages/obe/NbaTables.jsx';
import NbaWorkspaces from './pages/nba/Workspaces.jsx';
import NbaWorkspace from './pages/nba/Workspace.jsx';
import Qar from './pages/nba/Qar.jsx';
import QarEval from './pages/nba/QarEval.jsx';
import Atr from './pages/nba/Atr.jsx';
import AuditSchedule from './pages/nba/AuditSchedule.jsx';
import MyAudits from './pages/nba/MyAudits.jsx';
import AuditOverview from './pages/nba/AuditOverview.jsx';
import Permissions from './pages/Permissions.jsx';
import YearStatements from './pages/nba/YearStatements.jsx';
import Teams from './pages/nba/Teams.jsx';
import RecordStatus from './pages/nba/RecordStatus.jsx';
import RecordSettings from './pages/nba/RecordSettings.jsx';
import MyReport from './pages/MyReport.jsx';
import Readiness from './pages/nba/Readiness.jsx';
import SystemCheck from './pages/SystemCheck.jsx';
import FacultyReports from './pages/nba/FacultyReports.jsx';
import CourseShell from './pages/obe/course/CourseShell.jsx';
import CourseOverview from './pages/obe/course/Overview.jsx';
import CourseDetails from './pages/obe/course/Details.jsx';
import CourseWk from './pages/obe/course/CoWk.jsx';
import PiMapping from './pages/obe/course/PiMapping.jsx';
import Justify from './pages/obe/course/Justify.jsx';
import FinalMapping from './pages/obe/course/Final.jsx';
import CourseDocs from './pages/obe/course/Docs.jsx';
import CourseTools from './pages/obe/course/Tools.jsx';
import CourseAssess from './pages/obe/course/Assess.jsx';
import CourseAssessment from './pages/obe/course/Assessment.jsx';
import CourseInternal from './pages/obe/course/Internal.jsx';
import CourseResults from './pages/obe/course/Results.jsx';
import CourseAttainment from './pages/obe/course/Attainment.jsx';
import CourseGaps from './pages/obe/course/Gaps.jsx';
import CourseBook from './pages/obe/course/CourseBook.jsx';

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="empty">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword) return <ChangePassword forced />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RequireAuth><Layout /></RequireAuth>}>
        <Route index element={<Dashboard />} />
        <Route path="tasks" element={<Tasks />} />
        <Route path="my-report" element={<MyReport />} />
        <Route path="faculty-reports" element={<FacultyReports />} />
        <Route path="criteria" element={<Criteria />} />
        <Route path="nba" element={<NbaWorkspaces />} />
        <Route path="nba/readiness" element={<Readiness />} />
        <Route path="nba/statements" element={<YearStatements />} />
        <Route path="nba/teams" element={<Teams />} />
        <Route path="nba/records" element={<RecordStatus />} />
        <Route path="nba/records/settings" element={<RecordSettings />} />
        <Route path="nba/:code" element={<NbaWorkspace />} />
        <Route path="system-check" element={<SystemCheck />} />
        <Route path="qar" element={<QarEval />} />
        <Route path="qar/report" element={<Qar />} />
        <Route path="qar/atr" element={<Atr />} />
        <Route path="qar/schedule" element={<AuditSchedule />} />
        <Route path="qar/overview" element={<AuditOverview />} />
        <Route path="my-audits" element={<MyAudits />} />
        <Route path="permissions" element={<Permissions />} />
        <Route path="evidence" element={<Evidence />} />
        <Route path="settings" element={<Settings />} />
        <Route path="branding" element={<Branding />} />
        <Route path="users" element={<Users />} />
        <Route path="obe/institution" element={<Institution />} />
        <Route path="obe/departments" element={<Departments />} />
        <Route path="obe/outcomes" element={<Outcomes />} />
        <Route path="obe/department" element={<MyDepartment />} />
        <Route path="obe/categories" element={<Categories />} />
        <Route path="obe/years" element={<Years />} />
        <Route path="obe/faculty" element={<Faculty />} />
        <Route path="obe/students" element={<Students />} />
        <Route path="obe/streams" element={<Streams />} />
        <Route path="obe/course-types" element={<CourseTypes />} />
        <Route path="obe/courses" element={<Courses />} />
        <Route path="obe/offerings" element={<Offerings />} />
        <Route path="password" element={<ChangePassword />} />
        <Route path="courses" element={<MyCourses />} />
        <Route path="obe/progress" element={<ObeProgress />} />
        <Route path="obe/review/:oid" element={<ObeReview />} />
        <Route path="obe/reports" element={<ObeReports />} />
        <Route path="obe/nba" element={<NbaTables />} />
        <Route path="course/:oid" element={<CourseShell />}>
          <Route index element={<CourseOverview />} />
          <Route path="details" element={<CourseDetails />} />
          <Route path="wk" element={<CourseWk />} />
          <Route path="po" element={<PiMapping key="po" type="PO" />} />
          <Route path="pso" element={<PiMapping key="pso" type="PSO" />} />
          <Route path="justify" element={<Justify />} />
          <Route path="final" element={<FinalMapping />} />
          <Route path="docs" element={<CourseDocs />} />
          <Route path="tools" element={<CourseTools />} />
          <Route path="assess" element={<CourseAssess />} />
          <Route path="assess/internal" element={<CourseInternal />} />
          <Route path="assess/:aid" element={<CourseAssessment />} />
          <Route path="results" element={<CourseResults />} />
          <Route path="attainment" element={<CourseAttainment />} />
          <Route path="gaps" element={<CourseGaps />} />
          <Route path="book" element={<CourseBook />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
