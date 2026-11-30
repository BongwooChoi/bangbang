import { useState } from 'react';
import { CUSTOMER_AGES, CUSTOMER_GENDERS, type CustomerAge, type CustomerGender } from '@/lib/customers';
import { ZONES, type Zone } from '@/lib/geo';
import { featuredRestaurant } from '@/lib/recommendation';
import { CATEGORIES, type Category, type Restaurant } from '@/lib/restaurants';
import { EatplLink } from './eatpl-link';

export function FeaturedRestaurant({ rows, zone, onZone, loading, enriching, partial, error }: {
  zone: Zone; onZone: (zone: Zone) => void; rows?: Restaurant[]; loading: boolean; enriching?: boolean; partial?: boolean; error: string;
}) {
  const [category, setCategory] = useState<Category>('korean');
  const [age, setAge] = useState<CustomerAge>('all');
  const [gender, setGender] = useState<CustomerGender>('all');
  const hasCustomerFilter = age !== 'all' || gender !== 'all';
  const pick = featuredRestaurant(rows ?? [], category, age, gender);
  const topCustomer = pick?.customerGroups.find(group => group.rank === 1);
  return <section className="village-meal-card" aria-label="음식 종류별 매출 상위 가게">
    <div className="featured-zones" role="group" aria-label="추천 지역">
      {ZONES.map(option => <button type="button" key={option.id} aria-pressed={zone === option.id}
        onClick={() => onZone(option.id)}>{option.label}</button>)}
    </div>
    <div className="featured-categories" role="group" aria-label="추천 음식 종류">
      {CATEGORIES.filter(option => option.id !== 'all').map(option =>
        <button key={option.id} type="button" aria-pressed={category === option.id} onClick={() => setCategory(option.id)}>{option.label}</button>)}
    </div>
    <div className="featured-demographics" role="group" aria-label="주요 고객층">
      <label>고객 연령대<select value={age} onChange={event => setAge(event.target.value as CustomerAge)}>
        {CUSTOMER_AGES.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select></label>
      <label>고객 성별<select value={gender} onChange={event => setGender(event.target.value as CustomerGender)}>
        {CUSTOMER_GENDERS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select></label>
    </div>
    <div aria-live="polite" aria-atomic="true">
      {pick && !loading && !error ? <>
        <span className="village-meal-top">{pick.genre} · 같은 구·같은 업종 매출 상위 {pick.localRank}%</span>
        <strong className="village-meal-name">{pick.name}</strong>
        <p>{topCustomer && `주요 고객층 1위는 ${topCustomer.label} · `}뱅뱅사거리에서 직선 {pick.distance.toLocaleString('ko-KR')}m</p>
        <EatplLink className="village-meal-link" placement="list" source="recommendation" href={pick.eatplUrl} aria-label={`이 집 메뉴 구경하기 · ${pick.name}`}>이 집 메뉴 구경하기 <span aria-hidden="true">↗</span></EatplLink>
        {(enriching || partial) && <small>{enriching ? '주변 후보를 더 확인하고 있어요.' : '현재 불러온 가게 기준이에요.'}</small>}
      </> : <p>{error || (loading || enriching ? '가게별 매출 순위를 확인하고 있어요.' : '불러온 가게 중 이 조건에 맞는 매출 순위가 없어요.')}</p>}
    </div>
    {!pick && !loading && !enriching && !error && hasCustomerFilter &&
      <button type="button" className="featured-reset" onClick={() => {setAge('all'); setGender('all');}}>고객층 조건 풀기</button>}
  </section>;
}
