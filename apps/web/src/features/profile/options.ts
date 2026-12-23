import type {
  AcquisitionChannel, AgeBand, AudienceSize, CreatorMotivation,
  ExperienceLevel, Gender, LearningGoal,
} from '../../lib/types'

/**
 * Labels for the closed lists the profile form collects.
 *
 * The wire values are the enum names, so renaming a label here never silently re-buckets
 * historical answers - which is exactly what free-text collection would have done.
 */
export const AGE_BANDS: { value: AgeBand; label: string }[] = [
  { value: 'Under18', label: 'Under 18' },
  { value: 'From18To24', label: '18 to 24' },
  { value: 'From25To34', label: '25 to 34' },
  { value: 'From35To44', label: '35 to 44' },
  { value: 'From45To54', label: '45 to 54' },
  { value: 'From55Plus', label: '55 or over' },
  { value: 'PreferNotToSay', label: 'Prefer not to say' },
]

export const GENDERS: { value: Gender; label: string }[] = [
  { value: 'Woman', label: 'Woman' },
  { value: 'Man', label: 'Man' },
  { value: 'NonBinary', label: 'Non-binary' },
  { value: 'SelfDescribed', label: 'Prefer to self-describe' },
  { value: 'PreferNotToSay', label: 'Prefer not to say' },
]

export const GOALS: { value: LearningGoal; label: string; hint: string }[] = [
  { value: 'CareerChange', label: 'Change career', hint: 'Moving into a new field' },
  { value: 'Promotion', label: 'Get promoted', hint: 'Progress where I am' },
  { value: 'KeepSkillsCurrent', label: 'Stay current', hint: 'Keep up with my field' },
  { value: 'Hobby', label: 'Personal interest', hint: 'Learning for its own sake' },
  { value: 'AcademicStudy', label: 'Support my studies', hint: 'Alongside a course' },
  { value: 'TeamTraining', label: 'Train my team', hint: 'Learning for work' },
]

export const EXPERIENCE: { value: ExperienceLevel; label: string }[] = [
  { value: 'Beginner', label: 'New to this' },
  { value: 'Intermediate', label: 'Some experience' },
  { value: 'Advanced', label: 'Experienced' },
]

export const CHANNELS: { value: AcquisitionChannel; label: string }[] = [
  { value: 'SearchEngine', label: 'A search engine' },
  { value: 'SocialMedia', label: 'Social media' },
  { value: 'FriendOrColleague', label: 'A friend or colleague' },
  { value: 'Employer', label: 'My employer' },
  { value: 'OnlineAdvert', label: 'An advert' },
  { value: 'BlogOrPodcast', label: 'A blog or podcast' },
  { value: 'Other', label: 'Somewhere else' },
]

export const MOTIVATIONS: { value: CreatorMotivation; label: string }[] = [
  { value: 'EarnIncome', label: 'Earn an income' },
  { value: 'BuildAudience', label: 'Build an audience' },
  { value: 'PromoteMyBusiness', label: 'Promote my business' },
  { value: 'ShareExpertise', label: 'Share what I know' },
  { value: 'TrainMyTeam', label: 'Train my own team' },
]

export const AUDIENCES: { value: AudienceSize; label: string }[] = [
  { value: 'None', label: 'None yet' },
  { value: 'Under1k', label: 'Under 1,000' },
  { value: 'From1kTo10k', label: '1,000 to 10,000' },
  { value: 'From10kTo100k', label: '10,000 to 100,000' },
  { value: 'Over100k', label: 'Over 100,000' },
]

export const INDUSTRIES = [
  'Software and IT', 'Design', 'Marketing', 'Finance', 'Healthcare', 'Education',
  'Engineering', 'Manufacturing', 'Retail', 'Hospitality', 'Legal', 'Public sector',
  'Media', 'Science and research', 'Construction', 'Transport', 'Other',
]
