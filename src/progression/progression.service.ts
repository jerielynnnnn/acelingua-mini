import { ForbiddenException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

@Injectable()
export class ProgressionService {
  constructor(private readonly db: DataSource) {}

  async course(userId: number, courseId: number) {
    const rows = (await this.db.query(
      `SELECT l.id, EXISTS(SELECT 1 FROM quiz_attempts a WHERE a.lessonId=l.id AND a.userId=? AND a.passed=TRUE) AS passed FROM lessons l JOIN courses c ON c.id=l.courseId LEFT JOIN units u ON u.id=l.unitId WHERE l.courseId=? AND l.isPublished=TRUE AND c.isPublished=TRUE AND (l.unitId IS NULL OR u.isPublished=TRUE) ORDER BY COALESCE(u.unitOrder,999999),l.lessonOrder,l.id`,
      [userId, courseId],
    )) as { id: number; passed: number }[];
    const [enrollment] = await this.db.query(
      'SELECT id FROM enrollments WHERE userId=? AND courseId=?',
      [userId, courseId],
    );
    let previousPassed = true;
    return rows.map((row) => {
      const isCompleted = Boolean(Number(row.passed));
      const isUnlocked = Boolean(enrollment) && (isCompleted || previousPassed);
      previousPassed = previousPassed && isCompleted;
      return {
        id: row.id,
        isCompleted,
        isUnlocked,
        lockedReason: isUnlocked
          ? null
          : enrollment
            ? 'Pass the earlier lessons to unlock this lesson.'
            : 'Enroll in this course to start learning.',
      };
    });
  }
  async assertAccess(userId: number, courseId: number, lessonId: number) {
    const lesson = (await this.course(userId, courseId)).find(
      (row) => row.id === lessonId,
    );
    if (!lesson?.isUnlocked)
      throw new ForbiddenException(
        lesson?.lockedReason ||
          'This lesson is locked. Complete the earlier lessons first.',
      );
  }
}
