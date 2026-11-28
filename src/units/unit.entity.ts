
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from 'typeorm';

import { Course } from '../courses/course.entity';
import { Lesson } from '../lessons/lesson.entity';

@Entity('units')
export class Unit {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  courseId!: number;

  @ManyToOne(() => Course, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'courseId' })
  course!: Course;

  @Column({ length: 100 })
  sourceKey!: string;

  @Column({ type: 'int' })
  unitOrder!: number;

  @Column({ length: 150 })
  title!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'boolean', default: false })
  isPublished!: boolean;

  @OneToMany(() => Lesson, (lesson) => lesson.unit)
  lessons!: Lesson[];
}
