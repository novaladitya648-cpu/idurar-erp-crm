require('dns').setServers(['8.8.8.8', '1.1.1.1']);
require('dotenv').config({ path: '.env' });
require('dotenv').config({ path: '.env.local' });
const { globSync } = require('glob');
const fs = require('fs');
const { generate: uniqueId } = require('shortid');

const mongoose = require('mongoose');

// Aman dijalankan berulang: tidak membuat admin/setting ganda.
async function setupApp() {
  try {
    await mongoose.connect(process.env.DATABASE);

    const Admin = require('../models/coreModels/Admin');
    const AdminPassword = require('../models/coreModels/AdminPassword');
    const Setting = require('../models/coreModels/Setting');
    const PaymentMode = require('../models/appModels/PaymentMode');
    const Taxes = require('../models/appModels/Taxes');

    let admin = await Admin.findOne({ email: 'admin@admin.com', removed: false });
    if (!admin) {
      const newAdminPassword = new AdminPassword();
      const salt = uniqueId();
      const passwordHash = newAdminPassword.generateHash(salt, 'admin123');
      admin = await new Admin({
        email: 'admin@admin.com',
        name: 'IDURAR',
        surname: 'Admin',
        enabled: true,
        role: 'owner',
      }).save();
      await new AdminPassword({
        password: passwordHash,
        emailVerified: true,
        salt,
        user: admin._id,
      }).save();
      console.log('👍 Admin created : Done!  (admin@admin.com / admin123)');
    } else {
      console.log('👍 Admin sudah ada : dilewati');
    }

    const settingsFiles = globSync('./src/setup/defaultSettings/**/*.json');
    let added = 0;
    for (const filePath of settingsFiles) {
      const file = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      for (const s of file) {
        const exists = await Setting.findOne({ settingKey: String(s.settingKey).toLowerCase() });
        if (!exists) {
          await Setting.create(s);
          added += 1;
        }
      }
    }
    console.log(`👍 Settings : ${added} setting baru ditambahkan`);

    if ((await Taxes.countDocuments({ removed: false })) === 0) {
      await Taxes.insertMany([{ taxName: 'Tax 0%', taxValue: 0, isDefault: true }]);
      console.log('👍 Taxes created : Done!');
    }
    if ((await PaymentMode.countDocuments({ removed: false })) === 0) {
      await PaymentMode.insertMany([
        {
          name: 'Default Payment',
          description: 'Default Payment Mode (Cash , Wire Transfer)',
          isDefault: true,
        },
      ]);
      console.log('👍 PaymentMode created : Done!');
    }

    console.log('🥳 Setup completed :Success!  Lanjutkan dengan: npm run seed');
    process.exit();
  } catch (e) {
    console.log('\n🚫 Error! The Error info is below');
    console.log(e);
    process.exit(1);
  }
}

setupApp();
