const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const AssignedSchedule = sequelize.define('AssignedSchedule', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true
  },
  employeeId: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'employees', key: 'id' }
  },
  projectId: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'project_master', key: 'id' }
  },
  practiceId: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'practice_master', key: 'id' }
  },
  // dailyHours stored as JSON: { '1-Jul': 8, '2-Jul': 6, ... }
  dailyHours: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: {}
  },
  role: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  startDate: {
    type: DataTypes.DATEONLY,
    allowNull: true
  },
  endDate: {
    type: DataTypes.DATEONLY,
    allowNull: true
  },
  scheduledBy: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  scheduledAt: {
    type: DataTypes.DATE,
    allowNull: true
  }
}, {
  tableName: 'assigned_schedules',
  timestamps: true
});

module.exports = AssignedSchedule;
