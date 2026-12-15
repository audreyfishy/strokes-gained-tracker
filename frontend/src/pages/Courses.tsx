import React, { useState, useEffect } from 'react';
import apiClient from '../lib/apiClient';
import './Courses.css';

interface Course {
  id: string;
  name: string;
  short_name?: string;
  prefecture?: string;
  loops: Array<{
    name: string;
    short_name?: string;
    order: number;
  }>;
  tees: Array<{
    name: string;
    color?: string;
    rating?: number;
    slope?: number;
  }>;
  holes: Array<{
    number: number;
    par: number;
    yardages: Record<string, number>;
  }>;
  search_index: string[];
  metadata: Record<string, any>;
  created_at: string;
  updated_at: string;
}

export default function Courses() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [totalCount, setTotalCount] = useState(0);

  useEffect(() => {
    fetchCourses();
  }, []);

  const fetchCourses = async (query = '') => {
    try {
      setLoading(true);
      // バックエンドAPIからコースデータを検索
      const response = await apiClient.get(`/courses?q=${encodeURIComponent(query)}&limit=20`);
      const allCourses: Course[] = response.data;

      setCourses(allCourses);
      setTotalCount(allCourses.length);
    } catch (error) {
      console.error('Failed to fetch courses:', error);
      setCourses([]);
      setTotalCount(0);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    fetchCourses(searchQuery);
  };

  if (loading) {
    return (
      <div className="course-admin">
        <p>読み込み中...</p>
      </div>
    );
  }

  return (
    <section className="course-admin">
      <div>
        <h2>登録済みコース</h2>
        <p>一覧から編集したいコースを選ぶか、新しいコースを登録してください。</p>
        <form onSubmit={handleSearch} className="course-search" role="search">
          <label htmlFor="course-search-input">コース名や住所で検索</label>
          <div className="course-search__row">
            <input
              type="search"
              id="course-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="例: 東京ゴルフクラブ"
              autoComplete="off"
            />
            <button type="submit" className="ghost-btn">検索</button>
          </div>
        </form>
        {totalCount > 0 ? (
          <p className="course-search__meta">
            {totalCount}件のコースが見つかりました
          </p>
        ) : (
          <p className="course-search__meta">該当するコースが見つかりません。</p>
        )}
        {courses.length > 0 ? (
          <div className="course-grid">
            {courses.map((course) => {
              const holesCount = course.holes.length;
              const parTotal = course.holes.reduce((sum, hole) => sum + hole.par, 0);
              return (
                <article key={course.id} className="course-card">
                  <h3>{course.name}</h3>
                  {course.short_name && <p>{course.short_name}</p>}
                  {course.prefecture && <p>{course.prefecture}</p>}
                  <p>
                    {holesCount}ホール / PAR {parTotal}
                  </p>
                  <a className="ghost-btn" href={`/courses/${course.id}`}>
                    詳細を見る
                  </a>
                </article>
              );
            })}
          </div>
        ) : (
          <p>
            {searchQuery
              ? '該当するコースが見つかりません。'
              : 'まだコースが登録されていません。'}
          </p>
        )}
      </div>
    </section>
  );
}
