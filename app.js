require('dotenv').config();
const express = require('express');
const session = require('express-session');
const csrf = require('csurf');
const bcrypt = require('bcryptjs');
const bodyParser = require('body-parser');
const path = require('path');
const multer = require('multer');
const xlsx = require('xlsx');
const fs = require('fs');
const cookieParser = require('cookie-parser');
const { Op } = require('sequelize');

const sequelize = require('./config/database');

// Models
const Employee = require('./models/Employee');
const ProjectMaster = require('./models/ProjectMaster');
const PracticeMaster = require('./models/PracticeMaster');
const AssignedSchedule = require('./models/AssignedSchedule');

// Define associations
Employee.hasMany(AssignedSchedule, { foreignKey: 'employeeId', as: 'schedules' });
AssignedSchedule.belongsTo(Employee, { foreignKey: 'employeeId', as: 'employee' });

ProjectMaster.hasMany(AssignedSchedule, { foreignKey: 'projectId', as: 'schedules' });
AssignedSchedule.belongsTo(ProjectMaster, { foreignKey: 'projectId', as: 'project' });

PracticeMaster.hasMany(AssignedSchedule, { foreignKey: 'practiceId', as: 'schedules' });
AssignedSchedule.belongsTo(PracticeMaster, { foreignKey: 'practiceId', as: 'practice' });

// Sync database (creates tables if they don't exist)
sequelize.sync({ alter: true })
  .then(() => console.log('✅ MySQL connected and tables synced'))
  .catch(err => console.error('❌ MySQL error:', err));

const app = express();
const port = 3000;
app.use(express.json());

// Dummy Users
const users = [
  {
    email: 'admin@cbsl.com',
    password: bcrypt.hashSync('admin123', 10),
    role: 'admin'
  },
  {
    email: 'manager.DIH@cbsl.com',
    password: bcrypt.hashSync('123', 10),
    role: 'manager'
  }
];

// Multer for uploads
const upload = multer({ dest: 'uploads/' });

// EJS
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
const expressLayouts = require('express-ejs-layouts');
app.use(expressLayouts);
app.set('layout', 'sidebar-layout');

// Middleware
app.use(express.static(path.join(__dirname, 'public')));
app.use(bodyParser.urlencoded({ extended: false }));
app.use(cookieParser());

// Session
app.use(session({
  secret: 'mySecretKey',
  resave: false,
  saveUninitialized: true,
  cookie: {
    secure: false,
    httpOnly: true,
    sameSite: 'strict'
  }
}));

// CSRF
const csrfProtection = csrf({ cookie: false });

app.use((err, req, res, next) => {
  if (err.code === 'EBADCSRFTOKEN') {
    return res.status(403).send('Invalid CSRF token');
  }
  next(err);
});

// Auth Middleware
function isAuth(req, res, next) {
  if (req.session.user) return next();
  res.redirect('/login');
}

function isAdmin(req, res, next) {
  if (req.session.user?.role === 'admin') return next();
  res.status(403).send('Access Denied');
}

// ─── Helper ───────────────────────────────────────────────────────────────────

function formatDateKey(dateStr) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const d = new Date(dateStr);
    const day = d.getDate();
    const monthName = d.toLocaleString('default', { month: 'short' });
    return `${day}-${monthName}`;
  }
  if (/^\d{1,2}-[A-Za-z]{3}$/.test(dateStr)) return dateStr;
  const d = new Date(dateStr);
  if (!isNaN(d.getTime())) {
    return `${d.getDate()}-${d.toLocaleString('default', { month: 'short' })}`;
  }
  return dateStr;
}

// ─── Login Routes ─────────────────────────────────────────────────────────────

app.get('/', (req, res) => res.render('login'));

app.get('/login', csrfProtection, (req, res) => {
  res.render('login', {
    title: 'Login',
    messages: [],
    hasErrors: false,
    csrfToken: req.csrfToken(),
    layout: false
  });
});

app.post('/login', csrfProtection, async (req, res) => {
  const { email, password } = req.body;
  const user = users.find(u => u.email === email);
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.render('login', {
      title: 'Login',
      messages: ['Invalid credentials'],
      hasErrors: true,
      layout: false,
      csrfToken: req.csrfToken()
    });
  }
  req.session.user = user;
  if (user.role === 'manager') return res.redirect('/dashboard/manager');
  if (user.role === 'admin') return res.redirect('/dashboard/admin');
  res.status(403).send('Unauthorized role');
});

// ─── Dashboards ───────────────────────────────────────────────────────────────

app.get('/dashboard/manager', isAuth, (req, res) => {
  res.send('Project Manager Dashboard 📋');
});

app.get('/dashboard/admin', isAuth, isAdmin, csrfProtection, (req, res) => {
  res.render('admin-welcome', {
    csrfToken: req.csrfToken(),
    title: 'Welcome Admin',
    layout: 'sidebar-layout'
  });
});

// ─── View Employees ───────────────────────────────────────────────────────────

app.get('/dashboard/admin/view-employees', isAuth, isAdmin, csrfProtection, async (req, res) => {
  try {
    const search = req.query.search || '';
    const limit = req.query.limit ? (req.query.limit === 'all' ? null : parseInt(req.query.limit)) : null;

    const where = search ? {
      [Op.or]: [
        { name: { [Op.like]: `%${search}%` } },
        { empCode: { [Op.like]: `%${search}%` } },
        { payrollCompany: { [Op.like]: `%${search}%` } },
        { division: { [Op.like]: `%${search}%` } },
        { location: { [Op.like]: `%${search}%` } },
        { designation: { [Op.like]: `%${search}%` } },
        { homePractice: { [Op.like]: `%${search}%` } },
        { practiceManager: { [Op.like]: `%${search}%` } }
      ]
    } : {};

    const queryOptions = { where };
    if (limit) queryOptions.limit = limit;

    const employees = await Employee.findAll(queryOptions);

    res.render('admin-dashboard', {
      employees,
      search,
      limit: req.query.limit || 'all',
      csrfToken: req.csrfToken(),
      title: 'View Employees',
      layout: 'sidebar-layout'
    });
  } catch (err) {
    console.error('Error fetching employees:', err);
    res.status(500).send('Error loading employee list.');
  }
});

app.get('/api/employees/search', isAuth, isAdmin, async (req, res) => {
  try {
    const search = req.query.q || '';
    const where = search ? {
      [Op.or]: [
        { name: { [Op.like]: `%${search}%` } },
        { empCode: { [Op.like]: `%${search}%` } },
        { payrollCompany: { [Op.like]: `%${search}%` } },
        { division: { [Op.like]: `%${search}%` } },
        { location: { [Op.like]: `%${search}%` } },
        { designation: { [Op.like]: `%${search}%` } },
        { homePractice: { [Op.like]: `%${search}%` } },
        { practiceManager: { [Op.like]: `%${search}%` } }
      ]
    } : {};
    const employees = await Employee.findAll({ where, limit: 50 });
    res.json({ employees });
  } catch (err) {
    console.error('API search error:', err);
    res.status(500).json({ error: 'Failed to fetch employees' });
  }
});

// ─── Project Master ───────────────────────────────────────────────────────────

app.get('/view-project-master', isAuth, isAdmin, async (req, res) => {
  try {
    const projects = await ProjectMaster.findAll({ raw: true });
    res.render('view-project-master', {
      title: 'Project Master',
      projects,
      layout: 'sidebar-layout'
    });
  } catch (err) {
    console.error('Error loading project master:', err);
    res.status(500).send('Error loading project master records.');
  }
});

app.post('/project-master/add', isAuth, isAdmin, async (req, res) => {
  try {
    const { projectName, startDate, endDate, projectManager, cbslClient, dihClient } = req.body;
    await ProjectMaster.create({
      projectName,
      startDate: startDate ? startDate.split('T')[0] : null,
      endDate: endDate ? endDate.split('T')[0] : null,
      projectManager,
      cbslClient,
      dihClient
    });
    res.redirect('/view-project-master');
  } catch (err) {
    console.error('Error adding project:', err);
    res.status(500).send('Error adding project.');
  }
});

app.post('/project-master/edit', isAuth, isAdmin, async (req, res) => {
  try {
    const { id, _id, projectName, startDate, endDate, projectManager, cbslClient, dihClient } = req.body;
    const projectId = id || _id;
    await ProjectMaster.update({
      projectName,
      startDate: startDate ? startDate.split('T')[0] : null,
      endDate: endDate ? endDate.split('T')[0] : null,
      projectManager,
      cbslClient,
      dihClient
    }, { where: { id: projectId } });
    res.redirect('/view-project-master');
  } catch (err) {
    console.error('Error editing project:', err);
    res.status(500).send('Error editing project.');
  }
});

app.post('/project-master/delete/:id', isAuth, isAdmin, async (req, res) => {
  try {
    await ProjectMaster.destroy({ where: { id: req.params.id } });
    res.redirect('/view-project-master');
  } catch (err) {
    console.error('Error deleting project:', err);
    res.status(500).send('Error deleting project.');
  }
});

// ─── Employee Excel Upload ────────────────────────────────────────────────────

app.get('/upload-employees', isAuth, isAdmin, csrfProtection, (req, res) => {
  res.render('upload-employees', { csrfToken: req.csrfToken() });
});

app.post('/upload-employees',
  isAuth, isAdmin,
  upload.single('excelfile'),
  csrfProtection,
  async (req, res) => {
    const filePath = req.file.path;
    try {
      const workbook = xlsx.readFile(filePath);
      const sheetName = workbook.SheetNames[0];
      const data = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName]);

      for (const emp of data) {
        if (emp['Emp. Code'] && emp['Resource Name']) {
          await Employee.upsert({
            empCode: emp['Emp. Code'],
            name: emp['Resource Name'],
            payrollCompany: emp['Payroll Company'],
            division: emp['Division'],
            location: emp['Location'],
            designation: emp['Designation'],
            homePractice: emp['Home Practice'],
            practiceManager: emp['Practice Manager'],
            project: ''
          });
        }
      }
      fs.unlinkSync(filePath);
      res.redirect('/dashboard/admin/view-employees');
    } catch (err) {
      console.error('Excel Parse Error:', err);
      res.status(500).send('Error processing file.');
    }
  }
);

// ─── Project Master Upload ────────────────────────────────────────────────────

app.get('/upload-project-master', isAuth, isAdmin, csrfProtection, (req, res) => {
  res.render('upload-project-master', { csrfToken: req.csrfToken() });
});

const parseDate = (value) => {
  const date = new Date(value);
  return isNaN(date.getTime()) ? null : date.toISOString().split('T')[0];
};

app.post('/upload-project-master', isAuth, isAdmin, upload.single('projectFile'), csrfProtection, async (req, res) => {
  const filePath = req.file.path;
  try {
    const workbook = xlsx.readFile(filePath);
    const sheetName = workbook.SheetNames[0];
    const data = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName]);

    for (const row of data) {
      if (row['Project Name']) {
        await ProjectMaster.create({
          projectName: row['Project Name'],
          startDate: parseDate(row['Start Date']),
          endDate: parseDate(row['End Date']),
          projectManager: row['Project Manager'],
          cbslClient: row['CBSL Client'],
          dihClient: row['DIH Client']
        });
      }
    }
    fs.unlinkSync(filePath);
    res.redirect('/view-project-master');
  } catch (err) {
    console.error('Error uploading project master:', err);
    res.status(500).send('Upload failed.');
  }
});

// ─── Practice Master CRUD ─────────────────────────────────────────────────────

app.post('/practice-master/add', isAuth, isAdmin, async (req, res) => {
  try {
    const { practiceName, practiceManager } = req.body;
    await PracticeMaster.create({ practiceName, practiceManager });
    res.redirect('/view-practice-master');
  } catch (err) {
    console.error('Error adding practice:', err);
    res.status(500).send('Error adding practice.');
  }
});

app.post('/practice-master/edit', isAuth, isAdmin, async (req, res) => {
  try {
    const { id, _id, practiceName, practiceManager } = req.body;
    const practiceId = id || _id;
    await PracticeMaster.update({ practiceName, practiceManager }, { where: { id: practiceId } });
    res.redirect('/view-practice-master');
  } catch (err) {
    console.error('Error editing practice:', err);
    res.status(500).send('Error editing practice.');
  }
});

app.post('/practice-master/delete/:id', isAuth, isAdmin, async (req, res) => {
  try {
    await PracticeMaster.destroy({ where: { id: req.params.id } });
    res.redirect('/view-practice-master');
  } catch (err) {
    console.error('Error deleting practice:', err);
    res.status(500).send('Error deleting practice.');
  }
});

app.get('/upload-practice-master', isAuth, isAdmin, csrfProtection, (req, res) => {
  res.render('upload-practice-master', { csrfToken: req.csrfToken() });
});

app.post('/upload-practice-master', isAuth, isAdmin, upload.single('practiceFile'), csrfProtection, async (req, res) => {
  const filePath = req.file.path;
  try {
    const workbook = xlsx.readFile(filePath);
    const sheetName = workbook.SheetNames[0];
    const data = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName]);

    for (const row of data) {
      if (row['SW Practice']) {
        await PracticeMaster.create({
          practiceName: row['SW Practice'],
          practiceManager: row['Practice Manager']
        });
      }
    }
    fs.unlinkSync(filePath);
    res.redirect('/view-practice-master');
  } catch (err) {
    console.error('Error uploading practice master:', err);
    res.status(500).send('Upload failed.');
  }
});

app.get('/view-practice-master', isAuth, isAdmin, async (req, res) => {
  try {
    const practices = await PracticeMaster.findAll();
    res.render('view-practice-master', { practices });
  } catch (err) {
    console.error('Error fetching practice master:', err);
    res.status(500).send('Error loading practice master.');
  }
});

// ─── Assigned Resources ───────────────────────────────────────────────────────

app.get('/assigned-resources', isAuth, isAdmin, async (req, res) => {
  try {
    const employeeFilter = req.query.employee || '';
    const projectFilter = req.query.project || '';
    const monthFilter = req.query.month || '';

    const scheduleWhere = {};

    if (employeeFilter) {
      const empDoc = await Employee.findOne({ where: { empCode: employeeFilter } });
      if (empDoc) scheduleWhere.employeeId = empDoc.id;
    }
    if (projectFilter) {
      const projDoc = await ProjectMaster.findOne({ where: { projectName: projectFilter } });
      if (projDoc) scheduleWhere.projectId = projDoc.id;
    }

    const allSchedules = await AssignedSchedule.findAll({
      where: scheduleWhere,
      include: [
        { model: Employee, as: 'employee' },
        { model: ProjectMaster, as: 'project' },
        { model: PracticeMaster, as: 'practice' }
      ]
    });

    // Deduplicate: keep latest per employee+project
    const latestSchedules = {};
    for (const s of allSchedules) {
      const key = `${s.employeeId}-${s.projectId}`;
      if (!latestSchedules[key] || s.id > latestSchedules[key].id) {
        latestSchedules[key] = s;
      }
    }
    const uniqueSchedules = Object.values(latestSchedules);

    // Build date range for selected/current month
    let year, month;
    if (monthFilter) {
      const parts = monthFilter.split('-');
      year = parseInt(parts[0], 10);
      month = parseInt(parts[1], 10) - 1;
    } else {
      const now = new Date();
      year = now.getFullYear();
      month = now.getMonth();
    }
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const dateRange = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const dateObj = new Date(year, month, d);
      dateRange.push(`${dateObj.getDate()}-${dateObj.toLocaleString('default', { month: 'short' })}`);
    }

    const allYearDates = [];
    for (let d = new Date(`${year}-01-01`); d <= new Date(`${year}-12-31`); d.setDate(d.getDate() + 1)) {
      allYearDates.push(d.toISOString().slice(0, 10));
    }

    const allEmployees = await Employee.findAll({ attributes: ['empCode', 'name', 'division', 'designation'] });
    const allProjects = await ProjectMaster.findAll({ attributes: ['id', 'projectName', 'projectManager'] });

    res.render('assigned-resources', {
      schedules: uniqueSchedules,
      dateRange,
      allYearDates,
      allEmployees,
      allProjects,
      employeeFilter,
      projectFilter,
      monthFilter,
      errorMessage: req.query.error || '',
      layout: 'sidebar-layout',
      title: 'Assigned Resources'
    });
  } catch (err) {
    console.error('Error loading assigned resources page:', err);
    res.status(500).send('Internal Server Error');
  }
});

app.post('/assigned-resources', async (req, res) => {
  try {
    const { empCode, dailyHours, projectAssigned } = req.body;
    const employeeDoc = await Employee.findOne({ where: { empCode } });
    const projectDoc = await ProjectMaster.findOne({ where: { projectName: projectAssigned } });
    if (!employeeDoc || !projectDoc) {
      return res.status(400).json({ success: false, error: 'Employee or Project not found' });
    }

    let dailyHoursObj = {};
    if (typeof dailyHours === 'string') {
      try { dailyHoursObj = JSON.parse(dailyHours); } catch { dailyHoursObj = {}; }
    } else if (typeof dailyHours === 'object') {
      dailyHoursObj = dailyHours;
    }

    let formattedDailyHours = {};
    Object.keys(dailyHoursObj).forEach(date => {
      formattedDailyHours[formatDateKey(date)] = Number(dailyHoursObj[date]) || 0;
    });

    const existing = await AssignedSchedule.findOne({
      where: { employeeId: employeeDoc.id, projectId: projectDoc.id }
    });

    if (existing) {
      await existing.update({ dailyHours: formattedDailyHours });
      res.status(200).json({ success: true, schedule: existing, updated: true });
    } else {
      const newSchedule = await AssignedSchedule.create({
        employeeId: employeeDoc.id,
        projectId: projectDoc.id,
        dailyHours: formattedDailyHours
      });
      res.status(201).json({ success: true, schedule: newSchedule, created: true });
    }
  } catch (err) {
    console.error('Error in POST /assigned-resources:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/assigned-resources/:id', async (req, res) => {
  try {
    const schedule = await AssignedSchedule.findByPk(req.params.id);
    if (!schedule) return res.status(404).json({ success: false, error: 'Schedule not found' });
    res.json({ success: true, schedule });
  } catch (err) {
    console.error('Error in GET /assigned-resources/:id:', err);
    res.status(500).json({ success: false, error: 'Server error' });
  }
});

app.put('/assigned-resources/:id', async (req, res) => {
  try {
    const updateFields = {};

    const projectName = req.body['project[projectName]'] || (req.body.project && req.body.project.projectName);
    if (projectName) {
      const projectDoc = await ProjectMaster.findOne({ where: { projectName } });
      if (projectDoc) updateFields.projectId = projectDoc.id;
    }

    let dailyHoursObj = {};
    Object.keys(req.body).forEach(key => {
      const dhMatch = key.match(/^dailyHours\[(.+)\]$/);
      if (dhMatch) {
        dailyHoursObj[formatDateKey(dhMatch[1])] = Number(req.body[key]) || 0;
      }
    });

    if (Object.keys(dailyHoursObj).length > 0) {
      const currentSchedule = await AssignedSchedule.findByPk(req.params.id);
      if (currentSchedule && currentSchedule.employeeId) {
        for (const dateKey of Object.keys(dailyHoursObj)) {
          const otherSchedules = await AssignedSchedule.findAll({
            where: { employeeId: currentSchedule.employeeId, id: { [Op.ne]: req.params.id } }
          });
          let totalOther = 0;
          for (const sched of otherSchedules) {
            totalOther += Number((sched.dailyHours || {})[dateKey]) || 0;
          }
          const newTotal = totalOther + (Number(dailyHoursObj[dateKey]) || 0);
          if (newTotal > 8) {
            return res.status(400).json({ success: false, error: `Over allocation: Total hours exceed 8 on ${dateKey} (${newTotal} hours)` });
          }
        }
      }
      updateFields.dailyHours = dailyHoursObj;
    }

    const [updated] = await AssignedSchedule.update(updateFields, { where: { id: req.params.id } });
    if (updated) {
      const populated = await AssignedSchedule.findByPk(req.params.id, {
        include: [
          { model: Employee, as: 'employee' },
          { model: ProjectMaster, as: 'project' },
          { model: PracticeMaster, as: 'practice' }
        ]
      });
      res.json({ success: true, schedule: populated });
    } else {
      res.status(404).json({ success: false, error: 'Schedule not found' });
    }
  } catch (err) {
    console.error('Error in PUT /assigned-resources/:id:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/assigned-resources/:id', async (req, res) => {
  try {
    const deleted = await AssignedSchedule.destroy({ where: { id: req.params.id } });
    if (deleted) {
      res.json({ success: true });
    } else {
      res.status(404).json({ success: false, error: 'Schedule not found' });
    }
  } catch (err) {
    console.error('Error in DELETE /assigned-resources/:id:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Employee CRUD ────────────────────────────────────────────────────────────

app.get('/employees/add', isAuth, isAdmin, csrfProtection, async (req, res) => {
  try {
    const divisions = (await Employee.findAll({ attributes: [[sequelize.fn('DISTINCT', sequelize.col('division')), 'division']] })).map(e => e.division);
    const designations = (await Employee.findAll({ attributes: [[sequelize.fn('DISTINCT', sequelize.col('designation')), 'designation']] })).map(e => e.designation);
    const payrollCompanies = (await Employee.findAll({ attributes: [[sequelize.fn('DISTINCT', sequelize.col('payrollCompany')), 'payrollCompany']] })).map(e => e.payrollCompany);
    const locations = (await Employee.findAll({ attributes: [[sequelize.fn('DISTINCT', sequelize.col('location')), 'location']] })).map(e => e.location);
    const practices = await PracticeMaster.findAll();

    res.render('add-employee', {
      csrfToken: req.csrfToken(),
      title: 'Add Employee',
      divisions,
      designations,
      payrollCompanies,
      locations,
      practices,
      errors: []
    });
  } catch (err) {
    console.error('Error loading add-employee form:', err);
    res.status(500).send('Failed to load form');
  }
});

app.post('/employees/add', isAuth, isAdmin, csrfProtection, async (req, res) => {
  const { empCode, name, payrollCompany, division, location, designation, homePractice, practiceManager } = req.body;
  const errors = [];

  if (!empCode || !name || !division || !designation || !homePractice) {
    errors.push('All required fields must be filled');
  }

  const existing = await Employee.findOne({ where: { empCode } });
  if (existing) errors.push('Employee code already exists');

  if (errors.length > 0) {
    const divisions = (await Employee.findAll({ attributes: [[sequelize.fn('DISTINCT', sequelize.col('division')), 'division']] })).map(e => e.division);
    const designations = (await Employee.findAll({ attributes: [[sequelize.fn('DISTINCT', sequelize.col('designation')), 'designation']] })).map(e => e.designation);
    const payrollCompanies = (await Employee.findAll({ attributes: [[sequelize.fn('DISTINCT', sequelize.col('payrollCompany')), 'payrollCompany']] })).map(e => e.payrollCompany);
    const locations = (await Employee.findAll({ attributes: [[sequelize.fn('DISTINCT', sequelize.col('location')), 'location']] })).map(e => e.location);
    const practices = await PracticeMaster.findAll();
    return res.render('add-employee', {
      csrfToken: req.csrfToken(),
      title: 'Add Employee',
      divisions, designations, payrollCompanies, locations, practices, errors
    });
  }

  try {
    await Employee.create({ empCode, name, payrollCompany, division, location, designation, homePractice, practiceManager });
    res.redirect('/dashboard/admin/view-employees');
  } catch (err) {
    console.error('Error adding employee:', err);
    res.status(500).send('Failed to add employee');
  }
});

app.get('/employees/:id/edit', isAuth, isAdmin, csrfProtection, async (req, res) => {
  try {
    const employee = await Employee.findOne({ where: { empCode: req.params.id } });
    if (!employee) return res.status(404).send('Employee not found');
    res.render('edit-employee', { employee, csrfToken: req.csrfToken() });
  } catch (err) {
    console.error('Edit GET Error:', err);
    res.status(500).send('Server error');
  }
});

app.post('/employees/:id/edit', isAuth, isAdmin, csrfProtection, async (req, res) => {
  try {
    await Employee.update({
      empCode: req.body.empCode,
      name: req.body.name,
      payrollCompany: req.body.payrollCompany,
      division: req.body.division,
      location: req.body.location,
      designation: req.body.designation,
      homePractice: req.body.homePractice,
      practiceManager: req.body.practiceManager
    }, { where: { empCode: req.params.id } });
    res.redirect('/dashboard/admin/view-employees');
  } catch (err) {
    console.error('Edit POST Error:', err);
    res.status(500).send('Error updating employee');
  }
});

app.post('/employees/:id/delete', isAuth, isAdmin, csrfProtection, async (req, res) => {
  await Employee.destroy({ where: { empCode: req.params.id } });
  res.redirect('/dashboard/admin/view-employees');
});

app.get('/employees/:id/assign-project', isAuth, isAdmin, csrfProtection, async (req, res) => {
  const employee = await Employee.findOne({ where: { empCode: req.params.id } });
  if (!employee) return res.status(404).send('Employee not found');
  res.render('assign-project', { employee, csrfToken: req.csrfToken() });
});

app.post('/employees/:id/assign-project', isAuth, isAdmin, csrfProtection, async (req, res) => {
  await Employee.update({ project: req.body.project }, { where: { empCode: req.params.id } });
  res.redirect('/assigned-resources');
});

app.post('/employees/:id/dismiss-project', isAuth, isAdmin, csrfProtection, async (req, res) => {
  try {
    await Employee.update({ project: '' }, { where: { empCode: req.params.id } });
    res.redirect('/dashboard/admin/view-employees');
  } catch (err) {
    console.error('Dismiss Project Error:', err);
    res.status(500).send('Error dismissing project');
  }
});

// ─── Schedule Routes ──────────────────────────────────────────────────────────

app.get('/schedule', isAuth, isAdmin, csrfProtection, async (req, res) => {
  try {
    const employees = await Employee.findAll();
    const projects = await ProjectMaster.findAll();
    const practices = await PracticeMaster.findAll();
    res.render('schedule', {
      employees, projects, practices,
      csrfToken: req.csrfToken(),
      title: 'Assign Schedule',
      layout: 'sidebar-layout'
    });
  } catch (err) {
    console.error('Error loading schedule page:', err);
    res.status(500).send('Internal Server Error');
  }
});

// API: fetch employee by empCode
app.get('/api/employee/:empCode', async (req, res) => {
  try {
    const emp = await Employee.findOne({ where: { empCode: req.params.empCode } });
    if (!emp) return res.status(404).json({ error: 'Employee not found' });
    res.json({
      name: emp.name,
      payrollCompany: emp.payrollCompany,
      division: emp.division,
      project: emp.project,
      practice: emp.homePractice,
      practiceHead: emp.practiceManager
    });
  } catch (err) {
    res.status(500).json({ error: 'Internal error' });
  }
});

// API: fetch project by name
app.get('/api/project/:projectName', async (req, res) => {
  try {
    const project = await ProjectMaster.findOne({ where: { projectName: req.params.projectName } });
    if (!project) return res.status(404).json({ error: 'Project not found' });
    res.json(project);
  } catch (err) {
    res.status(500).json({ error: 'Internal error' });
  }
});

// API: fetch practice by name
app.get('/api/practice/:practiceName', async (req, res) => {
  try {
    const practice = await PracticeMaster.findOne({ where: { practiceName: req.params.practiceName } });
    if (!practice) return res.status(404).json({ error: 'Practice not found' });
    res.json({ practiceName: practice.practiceName, practiceManager: practice.practiceManager });
  } catch (err) {
    res.status(500).json({ error: 'Internal error' });
  }
});

// API: fetch project by ID
app.get('/api/project-by-id/:id', async (req, res) => {
  try {
    const project = await ProjectMaster.findByPk(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    res.json(project);
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Save assigned schedule (POST /schedule)
app.post('/schedule', async (req, res) => {
  try {
    const empCodes = Array.isArray(req.body.emp_ids) ? req.body.emp_ids : [req.body.emp_ids];
    const filteredEmpCodes = empCodes.filter(code => code?.trim());
    const startDate = new Date(req.body.start_date);
    const endDate = new Date(req.body.end_date);

    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      return res.status(400).send('Invalid start or end date.');
    }
    if (endDate < startDate) {
      return res.status(400).send('End date must be after start date.');
    }

    function getDateKeysSkipWeekends(start, end) {
      const keys = [];
      let d = new Date(start);
      while (d <= end) {
        const dayOfWeek = d.getDay();
        if (dayOfWeek !== 0 && dayOfWeek !== 6) {
          keys.push({ key: d.toISOString().slice(0, 10) });
        }
        d.setDate(d.getDate() + 1);
      }
      return keys;
    }
    const dateKeys = getDateKeysSkipWeekends(startDate, endDate);

    if (filteredEmpCodes.length === 1 && req.body['project_ids[]']) {
      const empCode = filteredEmpCodes[0];
      const employee = await Employee.findOne({ where: { empCode } });
      if (!employee) return res.redirect('/assigned-resources');

      const projectIds = Array.isArray(req.body['project_ids[]']) ? req.body['project_ids[]'] : [req.body['project_ids[]']];
      const hoursList = Array.isArray(req.body['hours_list[]']) ? req.body['hours_list[]'] : [req.body['hours_list[]']];

      // Over-allocation check
      let overAllocated = false;
      let overAllocDetails = [];
      for (const { key: dateKey } of dateKeys) {
        let newTotal = hoursList.reduce((sum, h) => sum + (Number(h) || 0), 0);
        const existingSchedules = await AssignedSchedule.findAll({ where: { employeeId: employee.id } });
        let existingTotal = existingSchedules.reduce((sum, s) => sum + (Number((s.dailyHours || {})[formatDateKey(dateKey)]) || 0), 0);
        for (let i = 0; i < projectIds.length; i++) {
          const sched = existingSchedules.find(s => String(s.projectId) === String(projectIds[i]));
          if (sched) existingTotal -= Number((sched.dailyHours || {})[formatDateKey(dateKey)]) || 0;
        }
        if (existingTotal + newTotal > 8) {
          overAllocated = true;
          overAllocDetails.push(`${formatDateKey(dateKey)}: ${existingTotal + newTotal} hours`);
        }
      }
      if (overAllocated) {
        return res.redirect(`/assigned-resources?error=${encodeURIComponent('Over allocation: Total hours for ' + empCode + ' exceed 8 on ' + overAllocDetails.join(', '))}`);
      }

      for (let i = 0; i < projectIds.length; i++) {
        const projectId = projectIds[i];
        const hours = Number(hoursList[i]) || 0;
        const existing = await AssignedSchedule.findOne({ where: { employeeId: employee.id, projectId } });
        const dailyHoursObj = existing ? { ...existing.dailyHours } : {};
        for (const { key: dateKey } of dateKeys) {
          dailyHoursObj[formatDateKey(dateKey)] = hours;
        }
        if (existing) {
          await existing.update({ dailyHours: dailyHoursObj, startDate: req.body.start_date, endDate: req.body.end_date });
        } else {
          await AssignedSchedule.create({ employeeId: employee.id, projectId, dailyHours: dailyHoursObj, startDate: req.body.start_date, endDate: req.body.end_date });
        }
      }
    } else {
      const projectId = req.body.project_id;
      const hours = Number(req.body.hours) || 0;

      for (const empCode of filteredEmpCodes) {
        const employee = await Employee.findOne({ where: { empCode } });
        if (!employee) continue;

        const existingSchedules = await AssignedSchedule.findAll({ where: { employeeId: employee.id } });
        let overAllocated = false;
        let overAllocDetails = [];
        for (const { key: dateKey } of dateKeys) {
          let existingTotal = existingSchedules.reduce((sum, s) => sum + (Number((s.dailyHours || {})[formatDateKey(dateKey)]) || 0), 0);
          const sched = existingSchedules.find(s => String(s.projectId) === String(projectId));
          if (sched) existingTotal -= Number((sched.dailyHours || {})[formatDateKey(dateKey)]) || 0;
          if (existingTotal + hours > 8) {
            overAllocated = true;
            overAllocDetails.push(`${formatDateKey(dateKey)}: ${existingTotal + hours} hours`);
          }
        }
        if (overAllocated) {
          return res.redirect(`/assigned-resources?error=${encodeURIComponent('Over allocation: Total hours for ' + empCode + ' exceed 8 on ' + overAllocDetails.join(', '))}`);
        }

        const existing = await AssignedSchedule.findOne({ where: { employeeId: employee.id, projectId } });
        const dailyHoursObj = existing ? { ...existing.dailyHours } : {};
        for (const { key: dateKey } of dateKeys) {
          dailyHoursObj[formatDateKey(dateKey)] = hours;
        }
        if (existing) {
          await existing.update({ dailyHours: dailyHoursObj, startDate: req.body.start_date, endDate: req.body.end_date });
        } else {
          await AssignedSchedule.create({ employeeId: employee.id, projectId, dailyHours: dailyHoursObj, startDate: req.body.start_date, endDate: req.body.end_date });
        }
      }
    }

    res.redirect('/assigned-resources');
  } catch (error) {
    console.error('Error assigning schedule:', error);
    res.status(500).send(`Something went wrong: ${error.message}`);
  }
});

// ─── Logout ───────────────────────────────────────────────────────────────────

app.get('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/login'));
});

// ─── Start Server ─────────────────────────────────────────────────────────────

app.listen(port, () => {
  console.log(`🚀 Server running at http://localhost:${port}`);
});
