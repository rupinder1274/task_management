const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Employee = sequelize.define('Employee', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true
  },
  empCode: {
    type: DataTypes.STRING(50),
    allowNull: false,
    unique: true
  },
  name: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  payrollCompany: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  division: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  location: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  designation: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  homePractice: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  practiceManager: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  project: {
    type: DataTypes.STRING(200),
    allowNull: true,
    defaultValue: ''
  }
}, {
  tableName: 'employees',
  timestamps: true
});

module.exports = Employee;
