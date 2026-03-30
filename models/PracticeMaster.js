const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const PracticeMaster = sequelize.define('PracticeMaster', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true
  },
  practiceName: {
    type: DataTypes.STRING(200),
    allowNull: false
  },
  practiceManager: {
    type: DataTypes.STRING(200),
    allowNull: true
  }
}, {
  tableName: 'practice_master',
  timestamps: true
});

module.exports = PracticeMaster;
