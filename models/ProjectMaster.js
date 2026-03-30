const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const ProjectMaster = sequelize.define('ProjectMaster', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true
  },
  projectName: {
    type: DataTypes.STRING(300),
    allowNull: false
  },
  startDate: {
    type: DataTypes.DATEONLY,
    allowNull: true
  },
  endDate: {
    type: DataTypes.DATEONLY,
    allowNull: true
  },
  projectManager: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  cbslClient: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  dihClient: {
    type: DataTypes.STRING(200),
    allowNull: true
  }
}, {
  tableName: 'project_master',
  timestamps: true
});

module.exports = ProjectMaster;
