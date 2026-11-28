
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
} from 'typeorm';

import { Lesson } from './lesson.entity';

@Entity('lesson_words')
export class LessonWord {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  lessonId!: number;

  @ManyToOne(() => Lesson, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'lessonId' })
  lesson!: Lesson;

  @Column({ type: 'int' })
  wordOrder!: number;

  @Column({
    type: 'varchar',
    length: 300,
  })
  nativeText!: string;

  @Column({
    type: 'varchar',
    length: 300,
  })
  romanization!: string;

  @Column({
    type: 'varchar',
    length: 500,
  })
  englishMeaning!: string;

  @Column({
    type: 'text',
    nullable: true,
  })
  usageNote!: string | null;

  // Explicitly use varchar instead of inferred Object.
  @Column({
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  audioPath!: string | null;

  @CreateDateColumn({
    type: 'timestamp',
  })
  createdAt!: Date;
}
