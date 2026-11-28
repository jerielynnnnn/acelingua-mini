
const fs = require("node:fs");
const path = require("node:path");
const mysql = require("mysql2/promise");
const { parse } = require("csv-parse/sync");

require("dotenv").config();

const folder = path.resolve(
  __dirname,
  "../curriculum-import"
);

function readCsv(filename) {
  const file = path.join(folder, filename);

  if (!fs.existsSync(file)) {
    throw new Error(`Missing file: ${file}`);
  }

  return parse(fs.readFileSync(file, "utf8"), {
    columns: true,
    skip_empty_lines: true,
    bom: true,
    trim: true,
  });
}

async function getId(connection, sql, values) {
  const [rows] = await connection.execute(sql, values);

  if (rows.length !== 1) {
    throw new Error(
      `Expected one database record, found ${rows.length}`
    );
  }

  return rows[0].id;
}

async function main() {
  const courses = readCsv("courses.csv");
  const units = readCsv("units.csv");
  const lessons = readCsv("lessons.csv");
  const questions = readCsv("quiz_questions.csv");

  if (
    courses.length !== 8 ||
    units.length !== 24 ||
    lessons.length !== 120 ||
    questions.length !== 360
  ) {
    throw new Error(
      "CSV record counts do not match the curriculum."
    );
  }

  // Validate all references before changing MySQL.
  const courseKeys = new Set(
    courses.map((c) => c.sourceKey)
  );
  const unitKeys = new Set(
    units.map((u) => u.sourceKey)
  );
  const lessonKeys = new Set(
    lessons.map((l) => l.sourceKey)
  );

  if (
    courseKeys.size !== courses.length ||
    unitKeys.size !== units.length ||
    lessonKeys.size !== lessons.length
  ) {
    throw new Error("Duplicate curriculum source keys.");
  }

  for (const unit of units) {
    if (!courseKeys.has(unit.courseSourceKey)) {
      throw new Error(`Unknown course: ${unit.sourceKey}`);
    }
  }

  for (const lesson of lessons) {
    if (
      !unitKeys.has(lesson.unitSourceKey) ||
      !courseKeys.has(lesson.courseSourceKey)
    ) {
      throw new Error(`Invalid lesson: ${lesson.sourceKey}`);
    }
  }

  for (const question of questions) {
    if (!lessonKeys.has(question.lessonSourceKey)) {
      throw new Error(
        `Unknown lesson for ${question.sourceKey}`
      );
    }
  }

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    charset: "utf8mb4",
  });

  try {
    await connection.beginTransaction();

    const courseIds = new Map();
    const unitIds = new Map();
    const lessonIds = new Map();

    // 1. Create or update the eight actual courses.
    for (const c of courses) {
      await connection.execute(
        `INSERT INTO courses
          (title, language, languageCode,
           description, isPublished,
           createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, NOW(), NOW())
         ON DUPLICATE KEY UPDATE
           title = VALUES(title),
           language = VALUES(language),
           description = VALUES(description),
           isPublished = VALUES(isPublished),
           updatedAt = NOW()`,
        [
          c.title,
          c.language,
          c.languageCode,
          c.description,
          c.isPublished.toLowerCase() === "true" ? 1 : 0,
        ]
      );

      const id = await getId(
        connection,
        "SELECT id FROM courses WHERE languageCode = ?",
        [c.languageCode]
      );

      courseIds.set(c.sourceKey, id);
    }

    console.log("Courses imported:", courseIds.size);

    // 2. Import the units.
    for (const u of units) {
      const courseId = courseIds.get(u.courseSourceKey);

      await connection.execute(
        `INSERT INTO units
          (courseId, sourceKey, unitOrder,
           title, description, isPublished)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           courseId = VALUES(courseId),
           unitOrder = VALUES(unitOrder),
           title = VALUES(title),
           description = VALUES(description),
           isPublished = VALUES(isPublished)`,
        [
          courseId,
          u.sourceKey,
          Number(u.unitOrder),
          u.title,
          u.description || null,
          u.status === "published" ? 1 : 0,
        ]
      );

      const id = await getId(
        connection,
        "SELECT id FROM units WHERE sourceKey = ?",
        [u.sourceKey]
      );

      unitIds.set(u.sourceKey, id);
    }

    console.log("Units imported:", unitIds.size);

    // 3. Import lessons with their actual content.
    for (const l of lessons) {
      const courseId = courseIds.get(l.courseSourceKey);
      const unitId = unitIds.get(l.unitSourceKey);

      const content = [
        `Learning objective: ${l.objective}`,
        "",
        l.explanation,
        "",
        `Practice situation: ${l.scenario}`,
        "",
        `Cultural note: ${l.culturalNote}`,
      ].join("\n");

      const vocabulary =
        `${l.expression} — ${l.meaning}`;

      await connection.execute(
        `INSERT INTO lessons
          (
            courseId, unitId, sourceKey, title,
            content, vocabulary, pronunciation,
            lessonOrder, isPublished,
            learningObjective, culturalNote,
            scenario, expression, meaning,
            xpReward, coinReward,
            createdAt, updatedAt
          )
         VALUES (
           ?, ?, ?, ?, ?, ?, ?, ?, ?,
           ?, ?, ?, ?, ?, ?, ?, NOW(), NOW()
         )
         ON DUPLICATE KEY UPDATE
           courseId = VALUES(courseId),
           unitId = VALUES(unitId),
           title = VALUES(title),
           content = VALUES(content),
           vocabulary = VALUES(vocabulary),
           pronunciation = VALUES(pronunciation),
           lessonOrder = VALUES(lessonOrder),
           isPublished = VALUES(isPublished),
           learningObjective = VALUES(learningObjective),
           culturalNote = VALUES(culturalNote),
           scenario = VALUES(scenario),
           expression = VALUES(expression),
           meaning = VALUES(meaning),
           xpReward = VALUES(xpReward),
           coinReward = VALUES(coinReward),
           updatedAt = NOW()`,
        [
          courseId,
          unitId,
          l.sourceKey,
          l.title,
          content,
          vocabulary,
          l.reading || null,
          Number(l.courseLessonOrder),
          l.status === "published" ? 1 : 0,
          l.objective,
          l.culturalNote || null,
          l.scenario || null,
          l.expression,
          l.meaning,
          Number(l.xpReward),
          Number(l.coinReward),
        ]
      );

      const id = await getId(
        connection,
        "SELECT id FROM lessons WHERE sourceKey = ?",
        [l.sourceKey]
      );

      lessonIds.set(l.sourceKey, id);
    }

    console.log("Lessons imported:", lessonIds.size);

    // 4. Import real quiz questions and answer keys.
    for (const q of questions) {
      if (q.type !== "multiple_choice") {
        throw new Error(
          `Unsupported activity type: ${q.type}`
        );
      }

      const choices = JSON.parse(q.choices);

      if (!Array.isArray(choices) || choices.length < 2) {
        throw new Error(`Invalid choices: ${q.sourceKey}`);
      }

      const correctIndex = choices.findIndex(
        (choice) =>
          String(choice.id) === String(q.correctChoiceId)
      );

      if (correctIndex < 0) {
        throw new Error(
          `Missing correct answer: ${q.sourceKey}`
        );
      }

      const options = choices.map(
        (choice) => String(choice.label)
      );

      await connection.execute(
        `INSERT INTO quiz_questions
          (
            lessonId, sourceKey, questionOrder,
            question, options, correctIndex,
            explanation, createdAt
          )
         VALUES (?, ?, ?, ?, ?, ?, ?, NOW())
         ON DUPLICATE KEY UPDATE
           lessonId = VALUES(lessonId),
           questionOrder = VALUES(questionOrder),
           question = VALUES(question),
           options = VALUES(options),
           correctIndex = VALUES(correctIndex),
           explanation = VALUES(explanation)`,
        [
          lessonIds.get(q.lessonSourceKey),
          q.sourceKey,
          Number(q.questionOrder),
          q.prompt,
          JSON.stringify(options),
          correctIndex,
          null,
        ]
      );
    }

    console.log("Quiz questions imported:", questions.length);

    await connection.commit();

    console.log(
      "SUCCESS: Curriculum imported into MySQL."
    );
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error("IMPORT FAILED:", error.message);
  process.exitCode = 1;
});
